import { useState, useEffect } from 'react';
import axios from 'axios';
import AgroEduVisualizer from './components/AgroEduVisualizer';
import { API_BASE, CLOUD_URL } from './config';
import GenericResourceModal from './components/GenericResourceModal';
import {
   Menu, X, Map as MapIcon, Leaf, Wrench, Calendar, Camera,
   Sprout, Globe, ChevronDown, Sun, Moon, Settings, MessageSquare, Activity, List, Zap, LogOut, Home, Target, Eye, EyeOff
} from 'lucide-react';
import { translations } from './translations';
import WeedsPanel from './components/Panels/WeedsPanel';
import PlantsPanel from './components/Panels/PlantsPanel';
import ResourceList from './components/ResourceList';

// API_BASE is now imported from config.js

function App() {
   const [lang, setLang] = useState(localStorage.getItem('fb_lang') || 'tr');
   const [isDarkMode, setIsDarkMode] = useState(localStorage.getItem('fb_theme') === 'dark');
   const [isLangOpen, setIsLangOpen] = useState(false);
   const t = translations[lang] || translations['tr'];

   const [email, setEmail] = useState('');
   const [password, setPassword] = useState('');
   const [showPassword, setShowPassword] = useState(false);
   const [isLoggedIn, setIsLoggedIn] = useState(false);
   const [status, setStatus] = useState('');
   const [isLoggingIn, setIsLoggingIn] = useState(false);

   const [manualCoords, setManualCoords] = useState({ x: 0, y: 0, z: 0 });
   const [realCoords, setRealCoords] = useState({ x: 0, y: 0, z: 0 });
   const [isLocked, setIsLocked] = useState(false);

   const [logs, setLogs] = useState(["[Sistem] Başlatıldı..."]);
   const [step, setStep] = useState(100);
   const [waterActive, setWaterActive] = useState(false);
   const [isMoving, setIsMoving] = useState(false);

   const [isMenuOpen, setIsMenuOpen] = useState(false);
   const [jwtToken, setJwtToken] = useState(null);
   const [deviceSerial, setDeviceSerial] = useState('');
   const [activeModal, setActiveModal] = useState({ isOpen: false, title: '', endpoint: '', filterParam: null });
   const [activePanel, setActivePanel] = useState(null);
   const [refreshTwin, setRefreshTwin] = useState(0);

   // Axios Authorization Başlığı Senkronizasyonu
   useEffect(() => {
      if (jwtToken) {
         axios.defaults.headers.common['Authorization'] = `Bearer ${jwtToken}`;
      } else {
         delete axios.defaults.headers.common['Authorization'];
      }
   }, [jwtToken]);

   const openModal = (title, endpoint, filterParam = null) => {
      if (!isLoggedIn) return;
      setActiveModal({ isOpen: true, title, endpoint, filterParam });
   };

   // 🛠️ TEMA SENKRONİZASYONU (KESİN ÇÖZÜM)
   useEffect(() => {
      localStorage.setItem('fb_theme', isDarkMode ? 'dark' : 'light');
      localStorage.setItem('fb_lang', lang);
      const body = document.body;
      if (isDarkMode) {
         body.style.backgroundColor = '#020617'; // bg-slate-950
         document.documentElement.classList.add('dark');
      } else {
         body.style.backgroundColor = '#f8fafc'; // bg-slate-50
         document.documentElement.classList.remove('dark');
      }
   }, [isDarkMode, lang]);

   const addLog = (msg) => {
      const time = new Date().toLocaleTimeString();
      setLogs(prev => [`[${time}] ${msg}`, ...prev].slice(0, 50));
   };

   const fetchCurrentPosition = async () => {
      try {
         const res = await axios.get(`${API_BASE}/bot/position`);
         const data = res.data;
         const pos = data?.location_data?.position || data?.position || data;
         if (pos && typeof pos.x !== 'undefined') {
            setRealCoords({ x: Number(pos.x), y: Number(pos.y), z: Number(pos.z) });
         }
         setIsLocked(!!(data?.informational_settings?.locked || data?.locked));
      } catch (err) { }
   };

   useEffect(() => {
      if (!isLoggedIn) return;
      const interval = setInterval(fetchCurrentPosition, 200);
      return () => clearInterval(interval);
   }, [isLoggedIn]);

   const moveRelative = async (dx = 0, dy = 0, dz = 0) => {
      if (isMoving) return;
      setIsMoving(true);
      try {
         await axios.post(`${API_BASE}/move/relative?x=${dx}&y=${dy}&z=${dz}`, {}, { timeout: 5000 });
         addLog(`${t.moveCommand}: ΔX:${dx} ΔY:${dy} ΔZ:${dz}`);
      } catch (err) {
         const msg = err.response?.data?.detail || err.message;
         addLog(`${t.error}: ${msg}`);
      }
      finally { setTimeout(() => setIsMoving(false), 800); }
   };

  const handleAbsoluteMove = async (targetCoords = null) => {
    if (isMoving) return;
    setIsMoving(true);
    try {
      const p = {
        x: (targetCoords && targetCoords.x !== undefined) ? Number(targetCoords.x) : (Number(manualCoords.x) || 0),
        y: (targetCoords && targetCoords.y !== undefined) ? Number(targetCoords.y) : (Number(manualCoords.y) || 0),
        z: (targetCoords && targetCoords.z !== undefined) ? Number(targetCoords.z) : (Number(manualCoords.z) || 0),
        speed: targetCoords ? (targetCoords.speed || 100) : 100
      };
      await axios.post(`${API_BASE}/move/absolute`, p, { timeout: 5000 });
      addLog(`${t.moveCommand}: X:${p.x} Y:${p.y} Z:${p.z}`);
    } catch (err) {
      const msg = err.response?.data?.detail || err.message;
      addLog(`${t.error}: ${msg}`);
    }
    finally { setTimeout(() => setIsMoving(false), 800); }
  };

  const handleHome = async (axis = "all") => {
    if (isMoving) return;
    setIsMoving(true);
    try {
      await axios.post(`${API_BASE}/control/home?axis=${axis}`);
      addLog(`${t.goHome || "Eve gidiliyor"}: ${axis}`);
    } catch (err) {
      addLog(`${t.error}: Homing başarısız.`);
    } finally {
      setTimeout(() => setIsMoving(false), 800);
    }
  };

  const handleFindHome = async (axis = "all") => {
    if (isMoving) return;
    setIsMoving(true);
    try {
      await axios.post(`${API_BASE}/control/find_home?axis=${axis}`);
      addLog(`${t.findHome || "Kalibrasyon başladı"}: ${axis}`);
    } catch (err) {
      addLog(`${t.error}: Kalibrasyon başlatılamadı.`);
    } finally {
      setTimeout(() => setIsMoving(false), 800);
    }
  };

  const toggleWater = async () => {
    const nextStatus = waterActive ? 0 : 1;
    try {
      await axios.post(`${API_BASE}/control/pin?pin=9&value=${nextStatus}`);
      setWaterActive(!waterActive);
      addLog(`${t.water}: ${nextStatus ? "AÇILDI" : "KAPATILDI"}`);
    } catch (err) {
      addLog(`${t.error}: Su kontrolü sağlanamadı.`);
    }
  };

   const handleLogin = async (e) => {
      e.preventDefault();
      setIsLoggingIn(true);
      setStatus(t.loggingIn);
      try {
         const response = await axios.post(`${API_BASE}/login`, { email: email.trim(), password });
         if (response.data.token) {
            setIsLoggedIn(true);
            setJwtToken(response.data.token.encoded);
            setDeviceSerial(response.data.token.unencoded?.bot || 'device_agrobot_1');
            addLog(t.botOnline);
         }
      } catch (error) { 
         const errDetail = error.response?.data?.detail;
         if (errDetail === "invalid") {
            setStatus(t.invalidCredentials);
         } else {
            setStatus(t.loginError); 
         }
      } finally {
         setIsLoggingIn(false);
      }
   };

   const c_bg = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-white';
   const c_text = isDarkMode ? 'text-white' : 'text-slate-800';
   const c_subtext = isDarkMode ? 'text-slate-400' : 'text-slate-400';
   const c_inner = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-100';
   const c_btn = isDarkMode 
      ? 'bg-slate-800 hover:bg-emerald-500 hover:-translate-y-0.5 active:scale-95 transition-all shadow-lg' 
      : 'bg-slate-100 hover:bg-emerald-500 hover:text-white hover:-translate-y-0.5 active:scale-95 transition-all shadow-md';

   if (!isLoggedIn) return (
      <div className={`min-h-screen flex items-center justify-center p-4`}>
         <div className={`p-12 rounded-[50px] shadow-2xl w-full max-w-md border ${c_bg}`}>
            <h2 className="text-3xl font-black text-center mb-8 italic uppercase tracking-tighter">{t.loginTitle}</h2>
            <form onSubmit={handleLogin} className="flex flex-col gap-4">
               <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-black text-slate-400 ml-2 uppercase">{t.emailLabel}</label>
                  <input type="email" placeholder={t.emailPlaceholder} className={`p-5 rounded-2xl outline-none border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-transparent'}`} onChange={(e) => setEmail(e.target.value)} required />
               </div>
               <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-black text-slate-400 ml-2 uppercase">{t.passwordLabel}</label>
                  <div className="relative flex items-center">
                     <input 
                        type={showPassword ? "text" : "password"} 
                        placeholder={t.passwordPlaceholder} 
                        className={`p-5 pr-14 rounded-2xl outline-none border w-full ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-transparent text-slate-800'}`} 
                        onChange={(e) => setPassword(e.target.value)} 
                        required 
                     />
                     <button 
                        type="button" 
                        onClick={() => setShowPassword(!showPassword)} 
                        className={`absolute right-4 p-2 rounded-xl transition-all ${isDarkMode ? 'text-slate-400 hover:text-white hover:bg-slate-700/50' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/50'}`}
                     >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                     </button>
                  </div>
               </div>
                {status && status !== t.loggingIn && (
                   <div className="p-4 rounded-2xl text-center text-xs font-bold leading-relaxed border bg-red-500/10 border-red-500/20 text-red-400 animate-pulse mt-2">
                      {status}
                   </div>
                )}
                <button 
                   type="submit" 
                   disabled={isLoggingIn}
                   className="bg-emerald-500 text-white font-black p-5 rounded-3xl hover:bg-emerald-400 hover:-translate-y-1 active:scale-95 transition-all shadow-[0_20px_40px_-10px_rgba(16,185,129,0.4)] uppercase mt-4 flex items-center justify-center gap-3 disabled:opacity-75 disabled:cursor-not-allowed"
                >
                   {isLoggingIn ? (
                      <>
                         <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                         {lang === 'tr' ? 'BAĞLANILIYOR...' : lang === 'de' ? 'VERBINDUNG...' : 'CONNECTING...'}
                      </>
                   ) : (
                      t.startSystem
                   )}
                </button>
             </form>
             <div className="mt-8 pt-8 border-t border-slate-100 flex justify-center">
                <div className="relative">
                   <button onClick={() => setIsLangOpen(!isLangOpen)} className={`flex items-center gap-3 px-6 py-3 rounded-2xl font-black text-[10px] uppercase border shadow-sm transition-all hover:-translate-y-0.5 active:scale-95 ${c_inner}`}>
                      <img src={`https://flagcdn.com/w40/${lang === 'en' ? 'gb' : lang}.png`} alt={lang} className="w-5 h-auto rounded-sm" />
                      {lang} <ChevronDown size={14} className={isLangOpen ? 'rotate-180' : ''} />
                   </button>
                   {isLangOpen && (
                      <div className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 border rounded-2xl shadow-2xl z-50 overflow-hidden ${c_bg}`}>
                         {['tr', 'en', 'de'].map(ln => (
                            <button key={ln} onClick={() => { setLang(ln); setIsLangOpen(false); }} className={`w-full p-4 text-left text-[11px] font-black hover:bg-emerald-500 hover:text-white transition-all uppercase flex items-center gap-3`}>
                               <img src={`https://flagcdn.com/w40/${ln === 'en' ? 'gb' : ln}.png`} alt={ln} className="w-5 h-auto rounded-sm shadow-sm" />
                               {ln === 'tr' ? 'Türkçe' : ln === 'en' ? 'English' : 'Deutsch'}
                            </button>
                         ))}
                      </div>
                   )}
                </div>
             </div>
         </div>
      </div>
   );

   return (
      <div className={`max-w-7xl mx-auto p-6 font-sans antialiased transition-colors duration-300 ${c_text}`}>

         {/* HEADER */}
         <header className={`flex justify-between items-center mb-8 p-6 rounded-[32px] shadow-xl border ${c_bg}`}>
            <div className="flex items-center gap-5">
               <button onClick={() => setIsMenuOpen(true)} className={`p-4 rounded-2xl transition-all ${c_inner} text-emerald-600`}>
                  <Menu size={24} />
               </button>
               <div className="flex flex-col">
                  <h1 className="text-xl font-black uppercase italic tracking-tighter text-emerald-600 leading-none">AGROBOT CONTROL</h1>
                  {deviceSerial && (
                     <div className="flex items-center gap-2 mt-1.5 ml-0.5">
                        <span className="relative flex h-2 w-2">
                           <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                           <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                        <span className="text-[9px] font-black tracking-widest text-emerald-500/80 uppercase font-mono">{deviceSerial}</span>
                     </div>
                  )}
               </div>
            </div>

            <div className="flex items-center gap-4">

               <button onClick={() => setIsDarkMode(!isDarkMode)} className={`p-2.5 rounded-xl transition-all shadow-sm hover:-translate-y-0.5 active:scale-90 border-2 ${isDarkMode ? 'bg-slate-800 border-yellow-400/20 text-yellow-400' : 'bg-white border-indigo-50 text-indigo-600'}`}>
                  {isDarkMode ? <Sun size={20} /> : <Moon size={20} />}
               </button>

               <button 
                  onClick={async () => {
                     try {
                        const res = await axios.post(`${API_BASE}/api/patrol/start`, {}, { headers: { Authorization: `Bearer ${jwtToken}` } });
                        if(res.data.status === 'success') {
                           alert('Otonom Tarama Tamamlandı! Fotoğraflar sekmesini kontrol edin. 🚜📸');
                        } else {
                           alert(`Hata: ${res.data.message}`);
                        }
                     } catch (err) { alert(`Hata: ${err.message}`); }
                  }} 
                  className="px-6 py-3 bg-blue-600 text-white rounded-2xl font-black text-sm hover:bg-blue-500 hover:-translate-y-0.5 active:scale-95 transition-all shadow-[0_10px_20px_-5px_rgba(37,99,235,0.5)] flex items-center gap-2"
               >
                  <Camera size={18} /> Otonom Tarama
               </button>

               <button onClick={() => axios.post(`${API_BASE}/control/stop`).then(() => addLog(t.estop)).catch(() => addLog("E-Stop Hata"))} className="px-8 py-3 bg-red-600 text-white rounded-2xl font-black text-sm hover:bg-red-500 hover:-translate-y-0.5 active:scale-95 transition-all shadow-[0_10px_20px_-5px_rgba(220,38,38,0.5)]">{t.estop}</button>
            </div>
         </header>

         {/* TOP CARDS */}
         <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 mb-8">
            {[
               { i: MapIcon, t: t.designer, d: t.mapPlants, bg: 'bg-emerald-500/10', txt: 'text-emerald-500', action: () => setActivePanel('designer') },
               { i: Leaf, t: t.plants, d: t.resources, bg: 'bg-emerald-500/10', txt: 'text-emerald-500', action: () => setActivePanel('plants') },
               { i: List, t: t.sequences, d: t.automation, bg: 'bg-orange-500/10', txt: 'text-orange-500', action: () => openModal(t.sequences, '/api/sequences') },
               { i: Calendar, t: t.regimens, d: t.schedules, bg: 'bg-indigo-500/10', txt: 'text-indigo-500', action: () => openModal(t.regimens, '/api/regimens') },
               { i: Zap, t: t.events, d: t.farmEvents, bg: 'bg-amber-500/10', txt: 'text-amber-500', action: () => openModal(t.events, '/api/farm_events') },
               { i: Sprout, t: t.weeds, d: t.resources, bg: 'bg-red-500/10', txt: 'text-red-500', action: () => setActivePanel('weeds') },
            ].map((c, idx) => (
               <button key={idx} onClick={c.action} className={`flex items-center gap-5 p-6 border rounded-[32px] shadow-md transition-all hover:scale-[1.03] hover:-translate-y-1 hover:shadow-xl active:scale-95 text-left ${c_bg}`}>
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${c.bg} ${c.txt}`}><c.i size={24} /></div>
                  <div>
                     <h3 className="font-black text-sm">{c.t}</h3>
                     <p className="text-[10px] uppercase font-bold text-slate-400">{c.d}</p>
                  </div>
               </button>
            ))}
         </div>

         <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* SOL KOLON - KONTROLLER */}
            <div className="flex flex-col gap-6 lg:col-span-1">
               <div className={`p-8 rounded-[40px] border shadow-sm ${c_bg}`}>
                  <h3 className="text-[11px] font-black uppercase text-slate-400 mb-6 tracking-widest">{t.systemStatus}</h3>
                  <div className={`p-6 rounded-3xl mb-6 flex justify-between items-center border ${c_inner}`}>
                     <div className="flex flex-col">
                        <span className="text-[10px] font-black text-slate-400 mb-1">{t.realPosition}</span>
                        <span className="font-mono font-black text-emerald-500 text-sm italic">X:{realCoords.x} Y:{realCoords.y} Z:{realCoords.z}</span>
                     </div>
                     <button onClick={() => setManualCoords(realCoords)} className="bg-emerald-500 text-white font-black px-4 py-2 rounded-xl text-[10px]">{t.fetch}</button>
                  </div>
                  <div className="grid grid-cols-2 gap-4 mb-4">
                     <button onClick={toggleWater} className={`py-4 rounded-2xl font-black text-[11px] transition-all hover:-translate-y-0.5 active:scale-95 ${waterActive ? 'bg-blue-600 text-white shadow-[0_10px_20px_-5px_rgba(37,99,235,0.5)]' : c_btn + ' text-blue-500'}`}>{t.water}</button>
                     <button onClick={() => isLocked && axios.post(`${API_BASE}/control/unlock`).then(() => addLog("Kilit açıldı")).catch(() => addLog("Kilit açılamadı"))} className={`py-4 rounded-2xl font-black text-[11px] hover:-translate-y-0.5 active:scale-95 transition-all ${isLocked ? 'bg-orange-500 text-white shadow-[0_10px_20px_-5px_rgba(249,115,22,0.5)]' : c_btn + ' text-slate-400 cursor-default'}`}>{isLocked ? "UNLOCK" : t.noLock}</button>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                     <button 
                       onClick={() => handleHome()} 
                       disabled={isMoving}
                       className={`py-4 rounded-2xl font-black text-[11px] transition-all hover:-translate-y-0.5 active:scale-95 flex items-center justify-center gap-2 ${isMoving ? 'opacity-50 cursor-not-allowed' : ''} ${c_btn} text-emerald-600`}
                     >
                       <Home size={16} /> {t.goHome || "EVE GİT"}
                     </button>
                     <button 
                       onClick={() => handleFindHome()} 
                       disabled={isMoving}
                       className={`py-4 rounded-2xl font-black text-[11px] transition-all hover:-translate-y-0.5 active:scale-95 flex items-center justify-center gap-2 ${isMoving ? 'opacity-50 cursor-not-allowed' : ''} ${c_btn} text-indigo-500`}
                     >
                       <Target size={16} /> {t.findHome || "KALİBRE ET"}
                     </button>
                  </div>
               </div>

               <div className={`p-10 rounded-[48px] border shadow-sm ${c_bg}`}>
                  <h3 className="text-[11px] font-black text-center text-slate-400 mb-10 tracking-widest uppercase">{t.xyzControl}</h3>
                  <div className="flex flex-col items-center mb-10">
                     <div className="grid grid-cols-3 gap-4 mb-6">
                        <div /> <button onClick={() => moveRelative(0, step, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>↑</button> <div />
                        <button onClick={() => moveRelative(-step, 0, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>←</button>
                        <button onClick={() => handleAbsoluteMove()} className="w-14 h-14 bg-cyan-600 text-white rounded-2xl font-black text-[10px] hover:-translate-y-1 active:scale-90 transition-all shadow-[0_10px_20px_-5px_rgba(8,145,178,0.5)]">GO</button>
                        <button onClick={() => moveRelative(step, 0, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>→</button>
                        <div /> <button onClick={() => moveRelative(0, -step, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>↓</button> <div />
                     </div>
                     <div className="flex gap-4 w-full justify-center">
                        <button onClick={() => moveRelative(0, 0, step)} className="w-14 h-14 bg-slate-950 text-white rounded-2xl font-black hover:bg-emerald-500 shadow-md">Z↑</button>
                        <button onClick={() => moveRelative(0, 0, -step)} className="w-14 h-14 bg-slate-950 text-white rounded-2xl font-black hover:bg-emerald-500 shadow-md">Z↓</button>
                     </div>
                  </div>
                  <div className={`p-2 rounded-2xl flex justify-between ${c_inner}`}>
                     {[10, 100, 500].map(s => (
                        <button key={s} onClick={() => setStep(s)} className={`px-5 py-2.5 rounded-xl text-[10px] font-black transition-all ${step === s ? (isDarkMode ? 'bg-slate-700 text-emerald-400 shadow-sm' : 'bg-white text-emerald-600 shadow-sm') : 'text-slate-400'}`}>{s}mm</button>
                     ))}
                  </div>
               </div>
            </div>

            {/* SAĞ KOLON - 3D VE PRECISE */}
            <div className="lg:col-span-2 flex flex-col gap-6">
               <div className={`h-[600px] bg-slate-900 rounded-[40px] overflow-hidden shadow-2xl relative border-4 ${isDarkMode ? 'border-slate-700' : 'border-white'}`}>
                  <AgroEduVisualizer 
                     coords={realCoords} 
                     waterActive={waterActive} 
                     token={jwtToken} 
                     refreshTrigger={refreshTwin} 
                     onRefresh={() => setRefreshTwin(prev => prev + 1)}
                     onGo={handleAbsoluteMove} 
                     activePanel={activePanel} 
                     onPanelClose={() => setActivePanel(null)} 
                     t={t} 
                     isDarkMode={isDarkMode} 
                  />
               </div>

               <div className={`p-8 rounded-[40px] border shadow-sm ${c_bg}`}>
                  <h3 className="text-[11px] font-black text-slate-400 uppercase italic mb-8">{t.preciseInput}</h3>
                  <div className="grid grid-cols-3 gap-6 mb-8">
                     {['x', 'y', 'z'].map(a => (
                        <div key={a} className="flex flex-col gap-3">
                           <label className="text-[9px] font-black text-slate-500 uppercase ml-2">{a} (mm)</label>
                           <input type="number" value={manualCoords[a]} onChange={(e) => setManualCoords({ ...manualCoords, [a]: e.target.value })} className={`p-5 rounded-2xl font-mono text-sm outline-none border transition-all ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-100'}`} />
                        </div>
                     ))}
                  </div>
                  <button onClick={() => handleAbsoluteMove()} disabled={isMoving} className="w-full py-5 bg-slate-950 text-white rounded-[24px] font-black text-xs uppercase tracking-widest hover:bg-emerald-500 hover:-translate-y-1 active:scale-[0.98] transition-all shadow-[0_20px_40px_-10px_rgba(0,0,0,0.5)] border border-white/5">{t.send}</button>
               </div>

               {/* KONSOL / LOGS */}
               <div id="system-console" className={`p-6 rounded-[32px] font-mono text-[10px] h-[150px] overflow-y-auto border ${isDarkMode ? 'bg-black text-emerald-500 border-slate-800' : 'bg-slate-900 text-emerald-300 border-transparent'}`}>
                  {logs.map((log, i) => (<p key={i} className={`mb-1 ${i === 0 ? "text-white" : "opacity-40"}`}>{log}</p>))}
               </div>
            </div>
         </div>

         {menuDrawer()}
         <GenericResourceModal isOpen={activeModal.isOpen} onClose={() => setActiveModal({ ...activeModal, isOpen: false })} title={activeModal.title} endpoint={activeModal.endpoint} filterParam={activeModal.filterParam} token={jwtToken} t={t} />
      </div>
   );

   function menuDrawer() {
      if (!isMenuOpen) return null;
      return (
         <div className="fixed inset-0 z-[99999] flex shadow-2xl animate-in fade-in duration-300">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsMenuOpen(false)}></div>
            <div className={`relative w-80 h-full p-8 flex flex-col overflow-y-auto transition-all animate-in slide-in-from-left duration-300 ${c_bg}`}>
               <h2 className="font-black text-xl italic mb-10 text-emerald-600 tracking-widest">{t.menu}</h2>
               <div className="flex flex-col gap-4 flex-grow">
                  <button onClick={() => { 
                     setIsMenuOpen(false);
                     const consoleElem = document.getElementById('system-console');
                     if (consoleElem) consoleElem.scrollIntoView({ behavior: 'smooth' });
                  }} className={`p-5 rounded-3xl font-black text-left flex items-center gap-4 transition-all hover:translate-x-2 ${c_btn}`}><Activity size={20} className="text-blue-500" /> {t.systemStatus}</button>
                  
                  <button onClick={() => { openModal(t.tools, '/api/tools'); setIsMenuOpen(false); }} className={`p-5 rounded-3xl font-black text-left flex items-center gap-4 transition-all hover:translate-x-2 ${c_btn}`}><Wrench size={20} className="text-amber-500" /> {t.tools}</button>
                  
                  <div className={`h-px my-2 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}></div>
                  
                  <button onClick={() => { openModal(t.sensors, '/api/sensors'); setIsMenuOpen(false); }} className={`p-5 rounded-3xl font-black text-left flex items-center gap-4 transition-all hover:translate-x-2 ${c_btn}`}><Zap size={20} className="text-orange-500" /> {t.sensors}</button>
                  
                  <button onClick={() => { openModal(t.photos, '/api/images'); setIsMenuOpen(false); }} className={`p-5 rounded-3xl font-black text-left flex items-center gap-4 transition-all hover:translate-x-2 ${c_btn}`}><Camera size={20} className="text-purple-500" /> {t.photos}</button>
                  
                  <button onClick={() => { openModal(t.messages, '/api/logs'); setIsMenuOpen(false); }} className={`p-5 rounded-3xl font-black text-left flex items-center gap-4 transition-all hover:translate-x-2 ${c_btn}`}><MessageSquare size={20} className="text-slate-500" /> {t.messages}</button>
                  
                  <div className={`h-px my-4 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}></div>
                  
                  <button onClick={() => { setIsMenuOpen(false); }} className={`p-5 rounded-3xl font-black text-left flex items-center gap-4 transition-all hover:translate-x-2 mb-2 ${c_btn}`}><Settings size={20} className="text-slate-400" /> {t.settings}</button>
                  
                  {/* DİL SEÇİCİ (MENU) */}
                  <div className="relative mb-6">
                     <button onClick={() => setIsLangOpen(!isLangOpen)} className={`w-full flex items-center justify-between p-5 rounded-3xl font-black text-[11px] uppercase border transition-all hover:translate-x-2 ${c_inner}`}>
                        <div className="flex items-center gap-4">
                           <img src={`https://flagcdn.com/w40/${lang === 'en' ? 'gb' : lang}.png`} alt={lang} className="w-6 h-auto rounded-sm shadow-sm" />
                           <span>{lang === 'tr' ? 'Türkçe' : lang === 'en' ? 'English' : 'Deutsch'}</span>
                       </div>
                       <ChevronDown size={14} className={isLangOpen ? 'rotate-180' : ''} />
                     </button>
                     {isLangOpen && (
                        <div className={`mt-3 border rounded-3xl shadow-2xl overflow-hidden ${isDarkMode ? 'bg-slate-800' : 'bg-white'}`}>
                           {['tr', 'en', 'de'].map(ln => (
                              <button key={ln} onClick={() => { setLang(ln); setIsLangOpen(false); }} className={`w-full p-5 text-left text-[11px] font-black hover:bg-emerald-500 hover:text-white transition-all uppercase flex items-center gap-4`}>
                                 <img src={`https://flagcdn.com/w40/${ln === 'en' ? 'gb' : ln}.png`} alt={ln} className="w-6 h-auto rounded-sm shadow-sm" />
                                 {ln === 'tr' ? 'Türkçe' : ln === 'en' ? 'English' : 'Deutsch'}
                              </button>
                           ))}
                        </div>
                     )}
                  </div>

                  <button onClick={() => { setIsLoggedIn(false); setIsMenuOpen(false); }} className="p-5 rounded-3xl font-black text-left flex items-center gap-4 transition-all bg-red-600/10 text-red-500 hover:bg-red-600 hover:text-white shadow-sm mt-auto mb-4 hover:translate-x-2"><LogOut size={20} /> {t.logout || "OTURUMU KAPAT"}</button>
               </div>
            </div>
         </div>
      );
   }
}

export default App;