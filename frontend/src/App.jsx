import { useState, useEffect } from 'react';
import axios from 'axios';
import FarmBotVisualizer from './components/FarmBotVisualizer';
import GenericResourceModal from './components/GenericResourceModal';
import {
   Menu, X, Map as MapIcon, Leaf, Wrench, Calendar, Camera,
   Sprout, Globe, ChevronDown, Sun, Moon
} from 'lucide-react';
import { translations } from './translations';

const API_BASE = "http://127.0.0.1:8000";

function App() {
   const [lang, setLang] = useState(localStorage.getItem('fb_lang') || 'tr');
   const [isDarkMode, setIsDarkMode] = useState(localStorage.getItem('fb_theme') === 'dark');
   const [isLangOpen, setIsLangOpen] = useState(false);
   const t = translations[lang] || translations['tr'];

   const [email, setEmail] = useState('');
   const [password, setPassword] = useState('');
   const [isLoggedIn, setIsLoggedIn] = useState(false);
   const [status, setStatus] = useState(t.loggingIn);

   const [manualCoords, setManualCoords] = useState({ x: 0, y: 0, z: 0 });
   const [realCoords, setRealCoords] = useState({ x: 0, y: 0, z: 0 });
   const [isLocked, setIsLocked] = useState(false);

   const [logs, setLogs] = useState(["[Sistem] Başlatıldı..."]);
   const [step, setStep] = useState(100);
   const [waterActive, setWaterActive] = useState(false);
   const [isMoving, setIsMoving] = useState(false);

   const [isMenuOpen, setIsMenuOpen] = useState(false);
   const [jwtToken, setJwtToken] = useState(null);
   const [activeModal, setActiveModal] = useState({ isOpen: false, title: '', endpoint: '', filterParam: null });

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
      const interval = setInterval(fetchCurrentPosition, 1000);
      return () => clearInterval(interval);
   }, [isLoggedIn]);

   const moveRelative = async (dx = 0, dy = 0, dz = 0) => {
      if (isMoving) return;
      setIsMoving(true);
      try {
         await axios.post(`${API_BASE}/move/relative?x=${dx}&y=${dy}&z=${dz}`);
         addLog(`Hareket: ${dx}/${dy}/${dz}`);
      } catch (err) { addLog("HATA: Hareket iletilemedi."); }
      finally { setTimeout(() => setIsMoving(false), 800); }
   };

   const handleAbsoluteMove = async () => {
      if (isMoving) return;
      setIsMoving(true);
      try {
         const p = { x: Number(manualCoords.x), y: Number(manualCoords.y), z: Number(manualCoords.z), speed: 100 };
         await axios.post(`${API_BASE}/move/absolute`, p);
         addLog(`Hedef: X:${p.x} Y:${p.y} Z:${p.z}`);
      } catch (err) { addLog("HATA: Gönderilemedi."); }
      finally { setTimeout(() => setIsMoving(false), 800); }
   };

   const handleLogin = async (e) => {
      e.preventDefault();
      setStatus(t.loggingIn);
      try {
         const response = await axios.post(`${API_BASE}/login`, { email: email.trim(), password });
         if (response.data.token) {
            setIsLoggedIn(true);
            setJwtToken(response.data.token.encoded);
            addLog(t.botOnline);
         }
      } catch (error) { setStatus(t.loginError); }
   };

   const c_bg = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-white';
   const c_text = isDarkMode ? 'text-white' : 'text-slate-800';
   const c_subtext = isDarkMode ? 'text-slate-400' : 'text-slate-400';
   const c_inner = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-100';
   const c_btn = isDarkMode ? 'bg-slate-800 hover:bg-emerald-500' : 'bg-slate-100 hover:bg-emerald-500 hover:text-white';

   if (!isLoggedIn) return (
      <div className={`min-h-screen flex items-center justify-center p-4`}>
         <div className={`p-12 rounded-[50px] shadow-2xl w-full max-w-md border ${c_bg}`}>
            <h2 className="text-3xl font-black text-center mb-8 italic uppercase tracking-tighter">{t.loginTitle}</h2>
            <form onSubmit={handleLogin} className="flex flex-col gap-4">
               <input type="email" placeholder={t.emailPlaceholder} className={`p-5 rounded-2xl outline-none border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-transparent'}`} onChange={(e) => setEmail(e.target.value)} required />
               <input type="password" placeholder={t.passwordPlaceholder} className={`p-5 rounded-2xl outline-none border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-transparent'}`} onChange={(e) => setPassword(e.target.value)} required />
               <button type="submit" className="bg-emerald-500 text-white font-black p-5 rounded-3xl hover:bg-emerald-600 transition-all uppercase">{t.startSystem}</button>
            </form>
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
               <h1 className="text-xl font-black uppercase italic tracking-tighter text-emerald-600">HARUN // FARMBOT CONTROL</h1>
            </div>

            <div className="flex items-center gap-4">
               {/* DİL SEÇİCİ */}
               <div className="relative">
                  <button onClick={() => setIsLangOpen(!isLangOpen)} className={`flex items-center gap-3 px-6 py-3 rounded-2xl font-black text-[10px] uppercase border ${c_inner}`}>
                     <Globe size={14} /> {lang} <ChevronDown size={14} className={isLangOpen ? 'rotate-180' : ''} />
                  </button>
                  {isLangOpen && (
                     <div className={`absolute top-full right-0 mt-2 w-48 border rounded-2xl shadow-2xl z-50 overflow-hidden ${c_bg}`}>
                        {['tr', 'en', 'de'].map(ln => (
                           <button key={ln} onClick={() => { setLang(ln); setIsLangOpen(false); }} className={`w-full p-4 text-left text-[11px] font-black hover:bg-emerald-500 hover:text-white transition-all uppercase`}>
                              {ln === 'tr' ? '🇹🇷 Türkçe' : ln === 'en' ? '🇬🇧 English' : '🇩🇪 Deutsch'}
                           </button>
                        ))}
                     </div>
                  )}
               </div>

               <button onClick={() => setIsDarkMode(!isDarkMode)} className={`p-4 rounded-2xl transition-all ${c_inner} ${isDarkMode ? 'text-yellow-400' : 'text-slate-400'}`}>
                  {isDarkMode ? <Sun size={22} /> : <Moon size={22} />}
               </button>

               <button onClick={() => axios.post(`${API_BASE}/control/stop`)} className="bg-red-500 text-white px-8 py-3.5 rounded-2xl font-black text-[11px] uppercase shadow-lg shadow-red-500/30">E-STOP</button>
            </div>
         </header>

         {/* TOP CARDS */}
         <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {[
               { i: Leaf, t: t.mapPlants, d: 'Farm Designer', col: 'emerald' },
               { i: Wrench, t: t.tools, d: 'Tool Bin', col: 'amber' },
               { i: Calendar, t: t.regimens, d: 'Events', col: 'blue' },
               { i: Camera, t: t.photos, d: 'Sensors', col: 'purple' }
            ].map((c, idx) => (
               <div key={idx} className={`flex items-center gap-5 p-6 border rounded-[32px] shadow-sm ${c_bg}`}>
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center bg-emerald-500/10 text-emerald-500`}><c.i size={24} /></div>
                  <div>
                     <h3 className="font-black text-sm">{c.t}</h3>
                     <p className="text-[10px] uppercase font-bold text-slate-400">{c.d}</p>
                  </div>
               </div>
            ))}
         </div>

         <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* SOL KOLON */}
            <div className="flex flex-col gap-6">
               <div className={`p-8 rounded-[40px] border shadow-sm ${c_bg}`}>
                  <h3 className="text-[11px] font-black uppercase text-slate-400 mb-6 tracking-widest">{t.systemStatus}</h3>
                  <div className={`p-6 rounded-3xl mb-6 flex justify-between items-center border ${c_inner}`}>
                     <div className="flex flex-col">
                        <span className="text-[10px] font-black text-slate-400 mb-1">{t.realPosition}</span>
                        <span className="font-mono font-black text-emerald-500 text-sm italic">X:{realCoords.x} Y:{realCoords.y} Z:{realCoords.z}</span>
                     </div>
                     <button onClick={() => fetchCurrentPosition()} className="bg-emerald-500 text-white font-black px-4 py-2 rounded-xl text-[10px]">{t.fetch}</button>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                     <button className={`py-4 rounded-2xl font-black text-[11px] ${waterActive ? 'bg-blue-500 text-white shadow-lg' : c_btn + ' text-blue-500'}`}>{t.water}</button>
                     <button className={`py-4 rounded-2xl font-black text-[11px] ${isLocked ? 'bg-orange-500 text-white shadow-lg' : c_btn + ' text-slate-400'}`}>{isLocked ? t.unlocked : t.noLock}</button>
                  </div>
               </div>

               <div className={`p-10 rounded-[48px] border shadow-sm ${c_bg}`}>
                  <h3 className="text-[11px] font-black text-center text-slate-400 mb-10 tracking-widest uppercase">{t.xyzControl}</h3>
                  <div className="flex justify-between items-center px-4 mb-10">
                     <div className="grid grid-cols-3 gap-4">
                        <div /> <button onClick={() => moveRelative(0, step, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>↑</button> <div />
                        <button onClick={() => moveRelative(-step, 0, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>←</button>
                        <button onClick={handleAbsoluteMove} className="w-14 h-14 bg-cyan-600 text-white rounded-2xl font-black text-[10px] shadow-lg shadow-cyan-500/20">GO</button>
                        <button onClick={() => moveRelative(step, 0, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>→</button>
                        <div /> <button onClick={() => moveRelative(0, -step, 0)} className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all font-black text-lg ${c_btn}`}>↓</button> <div />
                     </div>
                     <div className={`flex flex-col gap-4 border-l pl-8 ${isDarkMode ? 'border-slate-800' : 'border-slate-100'}`}>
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

            {/* SAĞ KOLON */}
            <div className="lg:col-span-2 flex flex-col gap-6">
               <div className={`h-[700px] bg-slate-900 rounded-[40px] overflow-hidden shadow-2xl relative border-4 ${isDarkMode ? 'border-slate-700' : 'border-white'}`}>
                  <FarmBotVisualizer coords={realCoords} waterActive={waterActive} token={jwtToken} />
               </div>

               <div className={`p-8 rounded-[40px] border shadow-sm ${c_bg}`}>
                  <h3 className="text-[11px] font-black text-slate-400 uppercase italic mb-8">{t.preciseInput}</h3>
                  <div className="grid grid-cols-3 gap-6 mb-8">
                     {['x', 'y', 'z'].map(a => (
                        <div key={a} className="flex flex-col gap-3">
                           <label className="text-[10px] font-black text-slate-500 uppercase ml-2">{a} (mm)</label>
                           <input type="number" value={manualCoords[a]} onChange={(e) => setManualCoords({ ...manualCoords, [a]: e.target.value })} className={`p-5 rounded-2xl font-mono text-sm outline-none border transition-all ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-100'}`} />
                        </div>
                     ))}
                  </div>
                  <button onClick={handleAbsoluteMove} disabled={isMoving} className="w-full py-5 bg-slate-950 text-white rounded-[24px] font-black text-xs uppercase tracking-widest hover:bg-emerald-600 transition-all shadow-xl shadow-black/20">{t.send}</button>
               </div>

               {/* KONSOL / LOGS */}
               <div className={`p-6 rounded-[32px] font-mono text-[11px] h-[180px] overflow-y-auto border ${isDarkMode ? 'bg-black text-emerald-500 border-slate-800' : 'bg-slate-900 text-emerald-300 border-transparent'}`}>
                  {logs.map((log, i) => (<p key={i} className={`mb-1 ${i === 0 ? "text-white" : "opacity-40"}`}>{log}</p>))}
               </div>
            </div>
         </div>

         {menuDrawer()}
         <GenericResourceModal isOpen={activeModal.isOpen} onClose={() => setActiveModal({ ...activeModal, isOpen: false })} title={activeModal.title} endpoint={activeModal.endpoint} filterParam={activeModal.filterParam} token={jwtToken} />
      </div>
   );

   function menuDrawer() {
      if (!isMenuOpen) return null;
      return (
         <div className="fixed inset-0 z-50 flex shadow-2xl animate-in fade-in duration-300">
            <div className="fixed inset-0 bg-black/60" onClick={() => setIsMenuOpen(false)}></div>
            <div className={`relative w-80 h-full p-8 flex flex-col transition-all ${c_bg}`}>
               <h2 className="font-black text-xl italic mb-10">MENÜ</h2>
               <button onClick={() => openModal(t.plants, '/api/points', { pointer_type: 'Plant' })} className={`p-4 rounded-2xl font-black text-left mb-2 transition-all ${c_btn}`}>🌿 {t.plants}</button>
               <button onClick={() => openModal(t.weeds, '/api/points', { pointer_type: 'Weed' })} className={`p-4 rounded-2xl font-black text-left mb-2 transition-all ${c_btn}`}>🌱 {t.weeds}</button>
            </div>
         </div>
      );
   }
}

export default App;