import { useState, useEffect } from 'react';
import axios from 'axios';
import FarmBotVisualizer from './components/FarmBotVisualizer';
import GenericResourceModal from './components/GenericResourceModal';
import {
  Menu, X, Map as MapIcon, Leaf, Wrench, Calendar, Camera, Cpu,
  Settings, HelpCircle, MessageSquare, ShoppingCart,
  Sprout, Target, Activity, ShieldAlert
} from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [status, setStatus] = useState('Giriş bekleniyor...');

  // 🎯 Hassas giriş state'i (Geri geldi)
  const [manualCoords, setManualCoords] = useState({ x: 0, y: 0, z: 0 });

  // 🛰️ Gerçek robot konumu (Diğer uygulamalardaki hareketleri yakalar)
  const [realCoords, setRealCoords] = useState({ x: 0, y: 0, z: 0 });
  const [isLocked, setIsLocked] = useState(false);

  const [logs, setLogs] = useState(["[Sistem] Başlatıldı..."]);
  const [step, setStep] = useState(100);
  const [waterActive, setWaterActive] = useState(false);
  const [isMoving, setIsMoving] = useState(false);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [jwtToken, setJwtToken] = useState(null);
  const [activeModal, setActiveModal] = useState({ isOpen: false, title: '', endpoint: '', filterParam: null });

  const openModal = (title, endpoint, filterParam = null) => {
    setIsMenuOpen(false);
    setActiveModal({ isOpen: true, title, endpoint, filterParam });
  };

  const addLog = (msg) => {
    const time = new Date().toLocaleTimeString();
    setLogs(prev => [`[${time}] ${msg}`, ...prev].slice(0, 50));
  };

  // 📍 Manuel Anlık Konum Çekme Fonksiyonu
  const fetchCurrentPosition = async (isManual = false) => {
    try {
      const res = await axios.get(`${API_BASE}/bot/position`);
      const data = res.data;

      const pos = data?.location_data?.position || data?.position || data;

      if (pos && typeof pos.x !== 'undefined') {
        const currentPos = {
          x: Number(pos.x),
          y: Number(pos.y),
          z: Number(pos.z)
        };
        setRealCoords(currentPos);

        if (isManual) {
          setManualCoords(currentPos);
          addLog(`Anlık Konum Alındı: X:${currentPos.x.toFixed(1)} Y:${currentPos.y.toFixed(1)} Z:${currentPos.z.toFixed(1)}`);
        }
      }

      setIsLocked(!!(data?.informational_settings?.locked || data?.locked));
    } catch (err) {
      if (isManual) addLog("HATA: Konum bilgisi alınamadı.");
    }
  };

  // 🚀 AKILLI TELEMETRİ TAKİBİ (0,0,0 Sorununu Çözen Kısım)
  useEffect(() => {
    if (!isLoggedIn) return;
    const interval = setInterval(() => fetchCurrentPosition(false), 800);
    return () => clearInterval(interval);
  }, [isLoggedIn]);

  // --- KONTROLLER ---
  const moveRelative = async (dx = 0, dy = 0, dz = 0) => {
    if (isMoving) return;
    setIsMoving(true);
    try {
      await axios.post(`${API_BASE}/move/relative?x=${dx}&y=${dy}&z=${dz}`);
      addLog(`Relative: ${dx}/${dy}/${dz} gönderildi.`);
    } catch (err) { addLog("HATA: Hareket iletilemedi."); }
    finally { setTimeout(() => setIsMoving(false), 1000); }
  };

  const handleAbsoluteMove = async () => {
    if (isMoving) return;
    setIsMoving(true);
    try {
      const payload = {
        x: Number(manualCoords.x),
        y: Number(manualCoords.y),
        z: Number(manualCoords.z),
        speed: 100
      };
      await axios.post(`${API_BASE}/move/absolute`, payload);
      addLog(`Hedefe: X:${payload.x} Y:${payload.y} Z:${payload.z}`);
    } catch (err) { addLog("HATA: Koordinat hatası."); }
    finally { setTimeout(() => setIsMoving(false), 1000); }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setStatus('Bağlanılıyor...');
    try {
      const response = await axios.post(`${API_BASE}/login`, { email: email.trim(), password });
      if (response.data.token) {
        setIsLoggedIn(true);
        setJwtToken(response.data.token.encoded);
        addLog("MQTT Aktif, Takip Başladı.");
      }
    } catch (error) { setStatus('Hata! 🔴'); }
  };

  if (!isLoggedIn) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="bg-white p-12 rounded-[48px] shadow-xl w-full max-w-md border border-slate-100">
        <h2 className="text-3xl font-black text-center mb-8">FarmBot Giriş</h2>
        <form onSubmit={handleLogin} className="flex flex-col gap-4">
          <input type="email" placeholder="E-Posta" className="p-4 bg-slate-50 rounded-2xl outline-none" onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Şifre" className="p-4 bg-slate-50 rounded-2xl outline-none" onChange={(e) => setPassword(e.target.value)} required />
          <button type="submit" className="bg-emerald-500 text-white font-bold p-5 rounded-3xl hover:bg-emerald-600 transition-all">Sistemi Başlat</button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 p-6 font-sans">

      {/* 🟢 HAMBURGER MENU OVERLAY & DRAWER */}
      {isMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsMenuOpen(false)}></div>
          <div className="relative w-80 max-w-[80vw] bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-left">
            <div className="p-6 flex justify-between items-center border-b border-slate-100">
              <h2 className="font-black text-slate-800 tracking-widest text-sm">MENÜ</h2>
              <button onClick={() => setIsMenuOpen(false)} className="p-2 hover:bg-slate-100 rounded-full transition-all">
                <X size={20} className="text-slate-500" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-1">
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-4 py-2 mt-2">Kaynaklar</h3>
              <button onClick={() => openModal('Weeds (Yabani Otlar)', '/api/points', { pointer_type: 'Weed' })} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 font-bold text-sm transition-all text-left"><ShieldAlert size={18} /> Weeds (Yabani Ot)</button>
              <button onClick={() => openModal('Seeds (Tohumlar)', '/api/points', { pointer_type: 'Plant' })} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 font-bold text-sm transition-all text-left"><Sprout size={18} /> Seeds (Tohumlar)</button>
              <button onClick={() => openModal('Points (Noktalar)', '/api/points', { pointer_type: 'GenericPointer' })} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 font-bold text-sm transition-all text-left"><Target size={18} /> Points (Noktalar)</button>
              <button onClick={() => openModal('Curves (Kavisler)', '/api/curves')} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 font-bold text-sm transition-all text-left"><Activity size={18} /> Curves (Kavisler)</button>

              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-4 py-2 mt-4">Sistem</h3>
              <button onClick={() => openModal('Kullanıcı Mesajları', '/api/logs', { type: ['info', 'success', 'warn', 'error', 'fun'] })} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-blue-50 text-slate-600 hover:text-blue-600 font-bold text-sm transition-all text-left"><MessageSquare size={18} /> Mesajlar</button>
              <button onClick={() => openModal('Sistem Logları', '/api/logs', { type: ['debug'] })} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-slate-100 text-slate-600 hover:text-slate-900 font-bold text-sm transition-all text-left"><Cpu size={18} /> Sistem Logları</button>
              <button onClick={() => openModal('Help / Diagnostic', '/api/diagnostic_dumps')} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-blue-50 text-slate-600 hover:text-blue-600 font-bold text-sm transition-all text-left"><HelpCircle size={18} /> Help</button>

              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-4 py-2 mt-4">Yönetim</h3>
              <button onClick={() => openModal('Sensor Readings', '/api/sensor_readings')} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-slate-100 text-slate-600 hover:text-slate-900 font-bold text-sm transition-all text-left"><Settings size={18} /> Settings</button>
              <button onClick={() => alert('Shop sayfasına yönlendirilecek...')} className="w-full flex items-center gap-4 px-4 py-3 rounded-2xl hover:bg-orange-50 text-slate-600 hover:text-orange-600 font-bold text-sm transition-all text-left"><ShoppingCart size={18} /> Shop</button>
            </div>

            <div className="p-6 border-t border-slate-100 text-center">
              <span className="text-[10px] text-slate-400 font-bold">FarmBot v15.9.3</span>
            </div>
          </div>
        </div>
      )}

      <header className="max-w-6xl mx-auto bg-white p-6 rounded-3xl shadow-sm flex justify-between items-center mb-6 border border-slate-100">
        <div className="flex items-center gap-4">
          <button onClick={() => setIsMenuOpen(true)} className="p-3 bg-slate-50 hover:bg-emerald-100 hover:text-emerald-600 text-slate-600 rounded-2xl transition-all shadow-sm group">
            <Menu size={24} className="group-hover:scale-110 transition-transform" />
          </button>
          <h1 className="text-xl font-black text-emerald-600 italic hidden sm:block">HARUN // FARMBOT CONTROL</h1>
        </div>
        <button onClick={() => axios.post(`${API_BASE}/control/stop`)} className="bg-red-500 text-white px-6 py-3 rounded-2xl font-black text-xs hover:bg-red-700 animate-pulse shadow-lg shadow-red-500/30">E-STOP</button>
      </header>

      {/* 🟢 ANA MODÜL KARTLARI (DASHBOARD HIGHLIGHTS) */}
      <div className="max-w-6xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <button onClick={() => openModal('Map & Plants', '/api/points', { pointer_type: 'Plant' })} className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm hover:shadow-md hover:border-emerald-200 transition-all group text-left flex flex-col justify-between h-32 relative overflow-hidden">
          <div className="w-10 h-10 bg-emerald-50 rounded-2xl flex items-center justify-center group-hover:bg-emerald-100 transition-colors z-10">
            <Leaf className="text-emerald-600 group-hover:scale-110 transition-transform" size={20} />
          </div>
          <div className="z-10">
            <h3 className="font-bold text-slate-800 text-sm">Map & Plants</h3>
            <p className="text-[10px] text-slate-400 font-semibold mt-1">Harita ve Bitkiler</p>
          </div>
          <MapIcon className="absolute -bottom-4 -right-4 text-emerald-50 opacity-40 group-hover:scale-110 transition-transform" size={80} />
        </button>

        <button onClick={() => openModal('Tools (Hayati Araçlar)', '/api/tools')} className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm hover:shadow-md hover:border-amber-200 transition-all group text-left flex flex-col justify-between h-32 relative overflow-hidden">
          <div className="w-10 h-10 bg-amber-50 rounded-2xl flex items-center justify-center group-hover:bg-amber-100 transition-colors z-10">
            <Wrench className="text-amber-600 group-hover:scale-110 transition-transform" size={20} />
          </div>
          <div className="z-10">
            <h3 className="font-bold text-slate-800 text-sm">Tools</h3>
            <p className="text-[10px] text-slate-400 font-semibold mt-1">Uçlar ve Ekipmanlar</p>
          </div>
          <Wrench className="absolute -bottom-4 -right-4 text-amber-50 opacity-40 group-hover:scale-110 transition-transform" size={80} />
        </button>

        <button onClick={() => openModal('Görevler ve Olaylar (Farm Events)', '/api/farm_events')} className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm hover:shadow-md hover:border-blue-200 transition-all group text-left flex flex-col justify-between h-32 relative overflow-hidden">
          <div className="w-10 h-10 bg-blue-50 rounded-2xl flex items-center justify-center group-hover:bg-blue-100 transition-colors z-10">
            <Calendar className="text-blue-600 group-hover:scale-110 transition-transform" size={20} />
          </div>
          <div className="z-10">
            <h3 className="font-bold text-slate-800 text-sm">Regimens & Events</h3>
            <p className="text-[10px] text-slate-400 font-semibold mt-1">Görev Planlamaları</p>
          </div>
          <Calendar className="absolute -bottom-4 -right-4 text-blue-50 opacity-40 group-hover:scale-110 transition-transform" size={80} />
        </button>

        <button onClick={() => openModal('Sensors & Devices', '/api/sensors')} className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm hover:shadow-md hover:border-purple-200 transition-all group text-left flex flex-col justify-between h-32 relative overflow-hidden">
          <div className="w-10 h-10 bg-purple-50 rounded-2xl flex items-center justify-center group-hover:bg-purple-100 transition-colors z-10">
            <Camera className="text-purple-600 group-hover:scale-110 transition-transform" size={20} />
          </div>
          <div className="z-10">
            <h3 className="font-bold text-slate-800 text-sm">Photos & Sensors</h3>
            <p className="text-[10px] text-slate-400 font-semibold mt-1">Kamera ve Ölçümler</p>
          </div>
          <Cpu className="absolute -bottom-4 -right-4 text-purple-50 opacity-40 group-hover:scale-110 transition-transform" size={80} />
        </button>
      </div>

      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="flex flex-col gap-6">
          <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100 flex flex-col justify-between">
            <h3 className="text-slate-400 font-black text-[10px] uppercase tracking-widest mb-4">Sistem Durumu</h3>

            {/* 📍 AÇIKÇA GÖSTERİLEN ANLIK KONUM */}
            <div className="bg-slate-50 p-4 rounded-2xl mb-4 flex justify-between items-center border border-slate-100">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Gerçek Konum</span>
                <span className="font-mono font-bold text-emerald-600 text-sm">
                  X: {realCoords.x.toFixed(0)} | Y: {realCoords.y.toFixed(0)} | Z: {realCoords.z.toFixed(0)}
                </span>
              </div>
              <button
                onClick={() => fetchCurrentPosition(true)}
                className="bg-emerald-100 text-emerald-700 p-2 rounded-xl text-[10px] font-bold hover:bg-emerald-200 transition-all flex items-center gap-1"
                title="Robotun şu anki konumunu çek ve inputlara yaz"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                ÇEK
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button onClick={() => axios.post(`${API_BASE}/control/pin?pin=9&value=${waterActive ? 0 : 1}`)} className={`p-4 rounded-2xl font-bold text-xs ${waterActive ? 'bg-blue-500 text-white' : 'bg-blue-50 text-blue-600'}`}>Su</button>
              <button
                onClick={() => axios.post(`${API_BASE}/control/unlock`)}
                className={`p-4 rounded-2xl font-bold text-xs transition-all ${isLocked ? 'bg-red-600 text-white animate-bounce' : 'bg-red-50 text-red-200 grayscale'}`}
              >
                {isLocked ? '🔓 KİLİDİ AÇ' : 'KİLİT YOK'}
              </button>
            </div>
          </div>

          <div className="bg-white p-8 rounded-[40px] shadow-sm border border-slate-100">
            <h3 className="text-slate-400 font-black text-[10px] uppercase tracking-widest mb-8 text-center">X / Y / Z Kontrolü</h3>
            <div className="flex justify-between items-center mb-8">
              <div className="grid grid-cols-3 gap-3">
                <div /> <button onClick={() => moveRelative(0, step, 0)} className="w-12 h-12 bg-slate-50 rounded-xl hover:bg-emerald-500 transition-all font-bold shadow-sm">↑</button> <div />
                <button onClick={() => moveRelative(-step, 0, 0)} className="w-12 h-12 bg-slate-50 rounded-xl hover:bg-emerald-500 transition-all font-bold shadow-sm">←</button>
                <button onClick={handleAbsoluteMove} className="w-12 h-12 bg-cyan-600 text-white rounded-xl font-bold text-[10px]">GO</button>
                <button onClick={() => moveRelative(step, 0, 0)} className="w-12 h-12 bg-slate-50 rounded-xl hover:bg-emerald-500 transition-all font-bold shadow-sm">→</button>
                <div /> <button onClick={() => moveRelative(0, -step, 0)} className="w-12 h-12 bg-slate-50 rounded-xl hover:bg-emerald-500 transition-all font-bold shadow-sm">↓</button> <div />
              </div>
              <div className="flex flex-col gap-3 border-l border-slate-100 pl-6">
                <button onClick={() => moveRelative(0, 0, step)} className="w-12 h-12 bg-slate-900 text-white rounded-xl font-bold hover:bg-emerald-500 transition-all shadow-md">Z↑</button>
                <button onClick={() => moveRelative(0, 0, -step)} className="w-12 h-12 bg-slate-900 text-white rounded-xl font-bold hover:bg-emerald-500 transition-all shadow-md">Z↓</button>
              </div>
            </div>
            <div className="flex justify-between bg-slate-50 p-2 rounded-2xl">
              {[10, 100, 500].map((sv) => (
                <button key={sv} onClick={() => setStep(sv)} className={`px-4 py-2 rounded-xl text-[10px] font-bold ${step === sv ? 'bg-white shadow-sm text-emerald-600' : 'text-slate-400'}`}>{sv}mm</button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 flex flex-col gap-6">
          <div style={{ height: 600 }}>
            {/* 🛰️ Visualizer'a realCoords gönderiyoruz, manual değil! */}
            <FarmBotVisualizer coords={realCoords} waterActive={waterActive} token={jwtToken} />
          </div>

          <div className="bg-white p-8 rounded-[32px] border border-slate-100 shadow-sm">
            <h3 className="font-bold text-slate-800 mb-6 uppercase text-[10px] tracking-widest">Hassas Koordinat Girişi (Geri Geldi)</h3>
            <div className="grid grid-cols-3 gap-4 mb-6">
              {['x', 'y', 'z'].map((axis) => (
                <div key={axis} className="flex flex-col gap-2">
                  <label className="text-[10px] font-black text-slate-400 ml-2">{axis.toUpperCase()} (mm)</label>
                  <input type="number" value={manualCoords[axis]} onChange={(e) => setManualCoords({ ...manualCoords, [axis]: e.target.value })} className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-sm font-mono outline-none focus:ring-2 focus:ring-emerald-500/10 transition-all" />
                </div>
              ))}
            </div>
            <button onClick={handleAbsoluteMove} disabled={isMoving} className="w-full py-4 text-white bg-slate-900 rounded-2xl font-bold text-xs uppercase tracking-widest hover:bg-black shadow-xl">GÖNDER</button>
          </div>

          <div className="bg-slate-900 p-6 rounded-[32px] text-emerald-400 font-mono text-[10px] h-[150px] overflow-y-auto border border-emerald-900/30">
            {logs.map((log, i) => (<p key={i} className={i === 0 ? "text-white" : "text-emerald-500/50"}>{log}</p>))}
          </div>
        </div>
      </div>

      {/* 🟢 GENERIC RESOURCE API MODAL */}
      <GenericResourceModal
        isOpen={activeModal.isOpen}
        onClose={() => setActiveModal({ ...activeModal, isOpen: false })}
        title={activeModal.title}
        endpoint={activeModal.endpoint}
        filterParam={activeModal.filterParam}
        token={jwtToken}
      />
    </div>
  );
}

export default App;