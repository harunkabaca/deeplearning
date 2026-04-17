import { useState } from 'react';
import axios from 'axios';

function App() {
  // --- STATE TANIMLAMALARI (En Üstte Olmalı) ---
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [status, setStatus] = useState('Sisteme giriş bekleniyor...');
  const [manualCoords, setManualCoords] = useState({ x: 0, y: 0, z: 0 });

  // --- FONKSİYONLAR ---
  const handleLogin = async (e) => {
    e.preventDefault();
    setStatus('Backend üzerinden FarmBot\'a bağlanılıyor...');

    try {
      const response = await axios.post('http://127.0.0.1:8000/login', {
        email: email.trim(),
        password: password
      });

      if (response.data.token) {
        console.log("Giriş Başarılı! Token:", response.data.token.encoded);
        setStatus('Sistem Çevrimiçi 🟢');
        setIsLoggedIn(true);
      } else if (response.data.error) {
        setStatus(`Hata: ${response.data.error}`);
      }
    } catch (error) {
      console.error("Bağlantı Hatası:", error);
      setStatus('Backend sunucusuna ulaşılamadı! (Python çalışıyor mu?) 🔴');
    }
  };

  const handleAbsoluteMove = async () => {
    try {
      await axios.post('http://127.0.0.1:8000/move/absolute', manualCoords);
      console.log("Hassas git komutu gönderildi:", manualCoords);
    } catch (err) {
      console.error("Hassas hareket hatası:", err);
    }
  };

  // --- DASHBOARD EKRANI ---
  if (isLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 font-sans">
        <header className="max-w-6xl mx-auto bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex justify-between items-center mb-8">
          <h1 className="text-xl font-black text-emerald-600">FARMBOT // OPERASYON</h1>
          <span className="text-xs font-bold bg-emerald-100 text-emerald-700 px-4 py-2 rounded-full uppercase tracking-widest italic">{status}</span>
        </header>

        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* SOL SÜTUN: KONTROLLER */}
          <div className="flex flex-col gap-6">
            {/* PERIPHERALS */}
            <div className="bg-white p-8 rounded-[32px] shadow-sm border border-slate-100">
              <h3 className="text-slate-400 font-black text-[10px] uppercase tracking-[0.2em] mb-6">Hızlı Servisler</h3>
              <div className="grid grid-cols-2 gap-4">
                <button onClick={() => axios.post('http://127.0.0.1:8000/peripheral?pin=8&state=1')} className="p-4 bg-blue-50 text-blue-600 rounded-2xl font-bold text-xs hover:bg-blue-500 hover:text-white transition-all">Sulamayı Aç</button>
                <button onClick={() => axios.post('http://127.0.0.1:8000/peripheral?pin=7&state=1')} className="p-4 bg-yellow-50 text-yellow-600 rounded-2xl font-bold text-xs hover:bg-yellow-500 hover:text-white transition-all">Işıkları Yak</button>
                <button onClick={() => axios.post('http://127.0.0.1:8000/peripheral?pin=9&state=1')} className="p-4 bg-red-50 text-red-600 rounded-2xl font-bold text-xs hover:bg-red-500 hover:text-white transition-all">Vakumu Çalıştır</button>
                <button onClick={() => axios.post('http://127.0.0.1:8000/peripheral?pin=8&state=0')} className="p-4 bg-slate-100 text-slate-400 rounded-2xl font-bold text-xs">Tümünü Durdur</button>
              </div>
            </div>

            {/* EKSEN KONTROLÜ */}
            <div className="bg-white p-8 rounded-[40px] shadow-sm border border-slate-100">
              <h3 className="text-slate-400 font-black text-[10px] uppercase tracking-[0.3em] mb-8 text-center">Eksen Kontrolü</h3>
              <div className="grid grid-cols-3 gap-4 max-w-[200px] mx-auto">
                <div />
                <button onClick={() => axios.post('http://127.0.0.1:8000/move', {y: 100})} className="w-14 h-14 bg-slate-50 hover:bg-emerald-500 hover:text-white rounded-2xl transition-all shadow-sm">↑</button>
                <div />
                <button onClick={() => axios.post('http://127.0.0.1:8000/move', {x: -100})} className="w-14 h-14 bg-slate-50 hover:bg-emerald-500 hover:text-white rounded-2xl transition-all shadow-sm">←</button>
                <button className="w-14 h-14 bg-cyan-500 text-white rounded-2xl font-black text-[10px]">H</button>
                <button onClick={() => axios.post('http://127.0.0.1:8000/move', {x: 100})} className="w-14 h-14 bg-slate-50 hover:bg-emerald-500 hover:text-white rounded-2xl transition-all shadow-sm">→</button>
                <div />
                <button onClick={() => axios.post('http://127.0.0.1:8000/move', {y: -100})} className="w-14 h-14 bg-slate-50 hover:bg-emerald-500 hover:text-white rounded-2xl transition-all shadow-sm">↓</button>
                <div />
              </div>
            </div>
          </div>

          {/* ORTA VE SAĞ SÜTUN: KAMERA VE HASSAS GİRİŞ */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* KAMERA ALANI */}
            <div className="bg-slate-200 rounded-[40px] flex items-center justify-center border-4 border-white shadow-inner min-h-[300px] relative overflow-hidden group">
              <div className="absolute top-6 left-6 bg-black/40 backdrop-blur-md px-4 py-1 rounded-full text-[10px] text-white font-black tracking-widest uppercase">
                Video Feed // AI Ready
              </div>
              <p className="text-slate-400 italic font-medium">Kamera akışı için YOLOv8 modülü bekleniyor...</p>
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
                      onChange={(e) => setManualCoords({...manualCoords, [axis]: parseFloat(e.target.value) || 0})}
                      className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
                      placeholder="0.0"
                    />
                  </div>
                ))}
              </div>
              <button 
                onClick={handleAbsoluteMove}
                className="w-full py-4 bg-slate-900 text-white rounded-2xl font-bold text-xs hover:bg-slate-800 transition-all shadow-xl shadow-slate-200"
              >
                KOORDİNATLARA GİT
              </button>
            </div>

            {/* LOG PANELİ */}
            <div className="bg-slate-900 p-6 rounded-[32px] text-emerald-400 font-mono text-[10px] h-[200px] overflow-y-auto shadow-inner">
              <div className="flex items-center gap-2 mb-4 border-b border-emerald-900 pb-2">
                <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
                <span className="uppercase font-black tracking-widest text-emerald-600">Sistem Logları</span>
              </div>
              <p>[12:45] X ekseni hareket emri gönderildi.</p>
              <p className="text-white/40">[12:46] Su pompası aktif edildi.</p>
              <p className="text-yellow-500">[12:47] Uyarı: Toprak nemi düşük (%12)</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- GİRİŞ EKRANI (isLoggedIn false ise burası döner) ---
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans p-4">
      <div className="relative p-12 bg-white rounded-[48px] w-full max-w-md shadow-[0_25px_60px_-15px_rgba(0,0,0,0.06)] border border-slate-100 overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-emerald-400 to-cyan-400"></div>

        <div className="text-center mb-10">
          <h2 className="text-4xl font-black text-slate-800 tracking-tighter">FarmBot</h2>
          <p className="text-cyan-600 text-[10px] mt-2 font-black tracking-[0.4em] uppercase">Giriş Protokolü</p>
        </div>

        <form onSubmit={handleLogin} className="flex flex-col gap-6">
          <input 
            type="email" 
            className="w-full bg-slate-50 text-slate-800 border-none rounded-2xl p-4 focus:ring-2 focus:ring-emerald-200 transition-all font-medium"
            placeholder="E-Posta" 
            value={email} 
            onChange={(e) => setEmail(e.target.value)} 
            required 
          />
          <input 
            type="password" 
            className="w-full bg-slate-50 text-slate-800 border-none rounded-2xl p-4 focus:ring-2 focus:ring-emerald-200 transition-all font-medium"
            placeholder="Şifre" 
            value={password} 
            onChange={(e) => setPassword(e.target.value)} 
            required 
          />
          <button 
            type="submit" 
            className="mt-4 w-full bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-white font-black py-5 rounded-3xl transition-all shadow-xl shadow-emerald-100 transform active:scale-95 uppercase text-xs tracking-widest"
          >
            Sistemi Başlat
          </button>
        </form>

        <div className="mt-10 text-center">
          <span className="text-[10px] text-slate-300 font-black tracking-widest uppercase bg-slate-50 px-4 py-2 rounded-full">
            {status}
          </span>
        </div>
      </div>
    </div>
  );
}

export default App;