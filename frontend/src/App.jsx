import { useState } from 'react';
import axios from 'axios';
import FarmBotVisualizer from './components/FarmBotVisualizer';

const API_BASE = "http://127.0.0.1:8000";

function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [status, setStatus] = useState('Sisteme giriş bekleniyor...');
  const [manualCoords, setManualCoords] = useState({ x: 0, y: 0, z: 0 });
  const [logs, setLogs] = useState(["[Sistem] Başlatılmaya hazır..."]);
  const [step, setStep] = useState(100);
  const [waterActive, setWaterActive] = useState(false);
  
  // SPAM KORUMASI İÇİN YENİ STATE
  const [isMoving, setIsMoving] = useState(false);

  const addLog = (msg) => {
    const time = new Date().toLocaleTimeString();
    setLogs(prev => [`[${time}] ${msg}`, ...prev].slice(0, 50));
  };

  const goHome = async () => {
    if (isMoving) return;
    setIsMoving(true);
    
    try {
      const homeCoords = { x: 1, y: 2, z: 0 };
      await axios.post(`${API_BASE}/move/absolute`, homeCoords);
      addLog(`🏠 Eve dönülüyor: (1, 2, 0)`);
      setManualCoords(homeCoords);
    } catch (err) {
      addLog("HATA: Home konumuna gidilemedi.");
    } finally {
      setTimeout(() => setIsMoving(false), 1500); // 1.5 saniye kilitle
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setStatus('FarmBot\'a bağlanılıyor...');
    try {
      const response = await axios.post(`${API_BASE}/login`, { email: email.trim(), password });
      if (response.data.token) {
        setStatus('Sistem Çevrimiçi 🟢');
        setIsLoggedIn(true);
        addLog("Giriş başarılı, MQTT tüneli aktif.");
      }
    } catch (error) {
      setStatus('Bağlantı Hatası! 🔴');
      addLog("HATA: Backend'e ulaşılamadı.");
    }
  };

  const moveRelative = async (x = 0, y = 0, z = 0) => {
    if (isMoving) return;
    setIsMoving(true);
    
    try {
      await axios.post(`${API_BASE}/move/relative?x=${x}&y=${y}&z=${z}`);
      addLog(`Hareket Emri: X:${x} Y:${y} Z:${z}`);
    } catch (err) {
      addLog("HATA: Hareket emri gönderilemedi.");
    } finally {
      setTimeout(() => setIsMoving(false), 1500); // 1.5 saniye kilitle
    }
  };

  const handleAbsoluteMove = async () => {
    if (isMoving) return;
    setIsMoving(true);
    
    try {
      await axios.post(`${API_BASE}/move/absolute`, manualCoords);
      addLog(`Hassas Git: X:${manualCoords.x} Y:${manualCoords.y} Z:${manualCoords.z}`);
    } catch (err) {
      addLog("HATA: Koordinat hatası.");
    } finally {
      setTimeout(() => setIsMoving(false), 1500); // 1.5 saniye kilitle
    }
  };

  const toggleDevice = async (pin, value, name) => {
    try {
      await axios.post(`${API_BASE}/control/pin?pin=${pin}&value=${value}`);
      addLog(`${name} ${value === 1 ? 'Açıldı' : 'Kapatıldı'}`);
    } catch (err) {
      addLog(`HATA: ${name} kontrol edilemedi.`);
    }
  };

  if (isLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 font-sans">
        {/* HEADER */}
        <header className="max-w-6xl mx-auto bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex justify-between items-center mb-8">
          <h1 className="text-xl font-black text-emerald-600 italic">HARUN // FARMBOT CONTROL</h1>
          <button
            onClick={() => axios.post(`${API_BASE}/control/stop`)}
            className="bg-red-500 text-white px-6 py-2 rounded-full font-black text-xs hover:bg-red-700 animate-pulse shadow-lg shadow-red-100"
          >
            E-STOP (DURDUR)
          </button>
        </header>

        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* SOL SÜTUN */}
          <div className="flex flex-col gap-6">
            {/* DONANIM SWİTCHLERİ */}
            <div className="bg-white p-8 rounded-[32px] shadow-sm border border-slate-100">
              <h3 className="text-slate-400 font-black text-[10px] uppercase tracking-[0.2em] mb-6">Donanım Switchleri</h3>
              <div className="grid grid-cols-2 gap-4">
                <button onClick={() => { toggleDevice(9, waterActive ? 0 : 1, "Su"); setWaterActive(!waterActive); }} className={`p-4 rounded-2xl font-bold text-xs transition-all ${waterActive ? 'bg-blue-500 text-white shadow-lg shadow-blue-200' : 'bg-blue-50 text-blue-600 hover:bg-blue-500 hover:text-white'}`}>{waterActive ? 'Sulamayı Kapat' : 'Sulamayı Aç'}</button>
                <button onClick={() => toggleDevice(7, 1, "Işık")} className="p-4 bg-yellow-50 text-yellow-600 rounded-2xl font-bold text-xs hover:bg-yellow-500 hover:text-white transition-all">Işıkları Yak</button>
                <button onClick={() => toggleDevice(10, 1, "Vakum")} className="p-4 bg-purple-50 text-purple-600 rounded-2xl font-bold text-xs hover:bg-purple-500 hover:text-white transition-all">Vakumu Çalıştır</button>
                <button onClick={() => axios.post(`${API_BASE}/control/unlock`)} className="p-4 bg-emerald-50 text-emerald-600 rounded-2xl font-bold text-xs hover:bg-emerald-500 hover:text-white transition-all">Kilidi Aç</button>
              </div>
            </div>

            {/* HAREKET KONTROLÜ */}
            <div className="bg-white p-8 rounded-[40px] shadow-sm border border-slate-100">
              <h3 className="text-slate-400 font-black text-[10px] uppercase tracking-[0.3em] mb-8 text-center">3D Hareket Kontrolü</h3>
              <div className="flex justify-between items-center gap-6 mb-8">
                <div className="grid grid-cols-3 gap-3">
                  <div />
                  <button 
                    onClick={() => moveRelative(0, step, 0)} 
                    disabled={isMoving}
                    className={`w-12 h-12 rounded-xl transition-all font-bold text-lg shadow-sm ${isMoving ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-slate-50 hover:bg-emerald-500 hover:text-white'}`}>↑</button>
                  <div />
                  <button 
                    onClick={() => moveRelative(-step, 0, 0)} 
                    disabled={isMoving}
                    className={`w-12 h-12 rounded-xl transition-all font-bold text-lg shadow-sm ${isMoving ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-slate-50 hover:bg-emerald-500 hover:text-white'}`}>←</button>
                  <button 
                    onClick={handleAbsoluteMove} 
                    disabled={isMoving}
                    className={`w-12 h-12 rounded-xl font-black text-[10px] shadow-md transition-all ${isMoving ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : 'bg-cyan-600 text-white shadow-cyan-100 hover:bg-cyan-500'}`}>GO</button>
                  <button 
                    onClick={() => moveRelative(step, 0, 0)} 
                    disabled={isMoving}
                    className={`w-12 h-12 rounded-xl transition-all font-bold text-lg shadow-sm ${isMoving ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-slate-50 hover:bg-emerald-500 hover:text-white'}`}>→</button>
                  <div />
                  <button 
                    onClick={() => moveRelative(0, -step, 0)} 
                    disabled={isMoving}
                    className={`w-12 h-12 rounded-xl transition-all font-bold text-lg shadow-sm ${isMoving ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-slate-50 hover:bg-emerald-500 hover:text-white'}`}>↓</button>
                  <div />
                </div>
                <div className="flex flex-col gap-3 border-l border-slate-100 pl-6">
                  <button 
                    onClick={() => moveRelative(0, 0, step)} 
                    disabled={isMoving}
                    className={`w-12 h-12 rounded-xl transition-all font-bold shadow-md ${isMoving ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : 'bg-slate-900 text-white hover:bg-emerald-500'}`}>Z↑</button>
                  <div className="w-12 h-12 flex items-center justify-center text-[10px] font-black text-slate-300 border-2 border-dashed border-slate-100 rounded-xl">AXIS</div>
                  <button 
                    onClick={() => moveRelative(0, 0, -step)} 
                    disabled={isMoving}
                    className={`w-12 h-12 rounded-xl transition-all font-bold shadow-md ${isMoving ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : 'bg-slate-900 text-white hover:bg-emerald-500'}`}>Z↓</button>
                </div>
              </div>
              <div className="flex justify-between bg-slate-50 p-2 rounded-2xl mb-4">
                {[1, 10, 100, 500, 1000].map((sv) => (
                  <button key={sv} onClick={() => setStep(sv)} className={`px-3 py-2 rounded-xl text-[10px] font-black transition-all ${step === sv ? 'bg-white shadow-sm text-emerald-600' : 'text-slate-400 hover:text-slate-600'}`}>
                    {sv}mm
                  </button>
                ))}
              </div>
              <button 
                onClick={goHome} 
                disabled={isMoving}
                className={`w-full py-4 rounded-2xl font-black text-[10px] uppercase tracking-[0.2em] transition-all shadow-sm border ${isMoving ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed' : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white border-indigo-100'}`}>
                🏠 Find Home (1, 2, 0)
              </button>
            </div>
          </div>

          {/* SAĞ SÜTUN */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* DİJİTAL İKİZ */}
            <div style={{ height: 600 }}>
              <FarmBotVisualizer coords={manualCoords} waterActive={waterActive} />
            </div>

            {/* HASSAS KOORDİNAT GİRİŞİ */}
            <div className="bg-white p-8 rounded-[32px] border border-slate-100 shadow-sm">
              <h3 className="font-bold text-slate-800 mb-6 uppercase text-[10px] tracking-[0.2em]">Hassas Koordinat Girişi</h3>
              <div className="grid grid-cols-3 gap-4 mb-6">
                {['x', 'y', 'z'].map((axis) => (
                  <div key={axis} className="flex flex-col gap-2">
                    <label className="text-[10px] font-black uppercase text-slate-400 ml-2">{axis}</label>
                    <input
                      type="number"
                      value={manualCoords[axis]}
                      onChange={(e) => setManualCoords({ ...manualCoords, [axis]: parseFloat(e.target.value) || 0 })}
                      className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/10 transition-all"
                    />
                  </div>
                ))}
              </div>
              <button 
                onClick={handleAbsoluteMove} 
                disabled={isMoving}
                className={`w-full py-4 text-white rounded-2xl font-bold text-xs transition-all shadow-xl uppercase tracking-widest ${isMoving ? 'bg-slate-300 shadow-none cursor-not-allowed' : 'bg-slate-900 hover:bg-black shadow-slate-200'}`}>
                Hedefe Kilitlen
              </button>
            </div>

            {/* LOG PANELİ */}
            <div className="bg-slate-900 p-6 rounded-[32px] text-emerald-400 font-mono text-[10px] h-[150px] overflow-y-auto shadow-inner border border-emerald-900/30">
              {logs.map((log, i) => (
                <p key={i} className={i === 0 ? "text-white" : "text-emerald-500/50"}>{log}</p>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // LOGIN EKRANI
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans p-4">
      <div className="relative p-12 bg-white rounded-[48px] w-full max-w-md shadow-xl border border-slate-100 overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-cyan-400"></div>
        <div className="text-center mb-10">
          <h2 className="text-4xl font-black text-slate-800 tracking-tighter">FarmBot</h2>
          <p className="text-cyan-600 text-[10px] mt-2 font-black tracking-[0.4em] uppercase">{status}</p>
        </div>
        <form onSubmit={handleLogin} className="flex flex-col gap-6">
          <input type="email" placeholder="E-Posta" className="w-full bg-slate-50 rounded-2xl p-4 border-none focus:ring-2 focus:ring-emerald-100 outline-none" onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Şifre" className="w-full bg-slate-50 rounded-2xl p-4 border-none focus:ring-2 focus:ring-emerald-100 outline-none" onChange={(e) => setPassword(e.target.value)} required />
          <button type="submit" className="w-full bg-gradient-to-r from-emerald-500 to-cyan-500 text-white font-black py-5 rounded-3xl uppercase text-xs tracking-widest shadow-lg shadow-emerald-100 active:scale-95 transition-all">
            Sistemi Başlat
          </button>
        </form>
      </div>
    </div>
  );
}

export default App;