import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Search, Plus, Leaf, Info } from 'lucide-react';
import { CLOUD_URL } from '../../config';

const OPENFARM_API = `${CLOUD_URL}/api/openfarm/crops`;

export default function DesignerPanel({ isOpen, onClose, token, onPlantsChanged, currentCoords, t }) {
  const [search, setSearch] = useState('');
  const [crops, setCrops] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedCrop, setSelectedCrop] = useState(null);

  // Yerel düzenlenebilir koordinat durumları (boş kalabilmesi için varsayılan olarak boş string veya sayı)
  const [plantX, setPlantX] = useState(0);
  const [plantY, setPlantY] = useState(0);
  const [plantZ, setPlantZ] = useState(0);

  // Haritadan gelen son koordinat değerlerini hafızada tutan referans
  const lastCoordsRef = React.useRef({ x: 0, y: 0, z: 0 });

  // 3D Haritadaki tıklama koordinatlarını yerel duruma senkronize et
  useEffect(() => {
    if (currentCoords) {
      const cx = Math.round(currentCoords.x);
      const cy = Math.round(currentCoords.y);
      const cz = Math.round(currentCoords.z);

      const last = lastCoordsRef.current;
      // Sadece ve sadece haritadan gelen GERÇEK DEĞERLER değiştiyse yerel durumu güncelle
      if (cx !== last.x || cy !== last.y || cz !== last.z) {
        lastCoordsRef.current = { x: cx, y: cy, z: cz };
        setPlantX(cx);
        setPlantY(cy);
        setPlantZ(cz);
      }
    }
  }, [currentCoords]);

  // Arama değiştiğinde tetiklenecek debouncer
  useEffect(() => {
    if (search.length > 2) {
      const delayDebounceFn = setTimeout(() => {
        searchCrops();
      }, 500);
      return () => clearTimeout(delayDebounceFn);
    }
  }, [search]);

  const searchCrops = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${OPENFARM_API}?filter=${search}`);
      setCrops(res.data.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddPlant = async (crop) => {
    if (!token) return;
    try {
      const payload = {
        pointer_type: 'Plant',
        name: crop.attributes.name,
        openfarm_slug: crop.attributes.slug,
        x: plantX === "" ? 0 : Number(plantX),
        y: plantY === "" ? 0 : Number(plantY),
        z: plantZ === "" ? 0 : Number(plantZ),
        radius: 50
      };
      await axios.post(`${CLOUD_URL}/api/points`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (onPlantsChanged) onPlantsChanged();
    } catch (err) {
      alert(t.error);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-[99998] bg-black/40 backdrop-blur-sm" onClick={onClose}></div>
      <div className="fixed inset-y-0 right-0 w-[420px] bg-slate-900 shadow-2xl z-[99999] flex flex-col border-l border-slate-800 animate-in slide-in-from-right duration-300 font-sans">
        
        <div className="p-6 border-b border-slate-800 flex items-center justify-between">
           <div className="flex items-center gap-4">
              <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
                 <X size={24} />
              </button>
              <h2 className="text-white text-xl font-black uppercase tracking-tight">{t.designer}</h2>
           </div>
        </div>

        <div className="p-6 bg-slate-800/50 border-b border-slate-800">
           <div className="flex flex-col gap-2 mb-4">
              <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">{t.coordinates}</span>
              <div className="bg-black/40 p-4 rounded-2xl flex gap-3 items-center border border-emerald-500/20">
                 <div className="flex-1 flex items-center gap-1.5">
                    <span className="text-emerald-500 font-mono font-bold text-xs">X:</span>
                    <input 
                       type="number"
                       value={plantX}
                       onChange={(e) => setPlantX(e.target.value === "" ? "" : Number(e.target.value))}
                       className="w-full bg-slate-900 border border-slate-700 rounded-xl text-white font-mono font-bold px-2 py-1.5 text-xs outline-none focus:border-emerald-500 transition-all shadow-inner"
                    />
                 </div>
                 <div className="flex-1 flex items-center gap-1.5">
                    <span className="text-emerald-500 font-mono font-bold text-xs">Y:</span>
                    <input 
                       type="number"
                       value={plantY}
                       onChange={(e) => setPlantY(e.target.value === "" ? "" : Number(e.target.value))}
                       className="w-full bg-slate-900 border border-slate-700 rounded-xl text-white font-mono font-bold px-2 py-1.5 text-xs outline-none focus:border-emerald-500 transition-all shadow-inner"
                    />
                 </div>
                 <div className="flex-1 flex items-center gap-1.5">
                    <span className="text-emerald-500 font-mono font-bold text-xs">Z:</span>
                    <input 
                       type="number"
                       value={plantZ}
                       onChange={(e) => setPlantZ(e.target.value === "" ? "" : Number(e.target.value))}
                       className="w-full bg-slate-900 border border-slate-700 rounded-xl text-white font-mono font-bold px-2 py-1.5 text-xs outline-none focus:border-emerald-500 transition-all shadow-inner"
                    />
                 </div>
              </div>
           </div>
           
           <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
              <input 
                 type="text" 
                 placeholder={t.searchPlaceholder} 
                 value={search}
                 onChange={(e) => setSearch(e.target.value)}
                 className="w-full bg-slate-900 border border-slate-700 rounded-2xl text-white pl-12 pr-4 py-4 outline-none text-sm focus:border-emerald-500 transition-all shadow-inner"
              />
           </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3" style={{ scrollbarWidth: 'thin' }}>
           {loading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-4">
                 <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
                 <span className="text-slate-500 font-bold text-xs uppercase tracking-widest">{t.loadingData}</span>
              </div>
           ) : crops.length === 0 ? (
              <div className="py-12 text-center text-slate-600 font-bold text-sm">
                 {search.length < 3 ? "Lütfen en az 3 harf girin" : t.noData}
              </div>
           ) : (
              crops.map(crop => (
                 <div key={crop.id} className="group bg-slate-800/40 border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-800 rounded-[24px] p-4 flex items-center justify-between transition-all cursor-default">
                    <div className="flex items-center gap-4">
                       <div className="w-14 h-14 rounded-2xl bg-black/40 flex items-center justify-center text-2xl overflow-hidden border border-slate-700">
                          {crop.attributes.main_image_path && !crop.attributes.main_image_path.includes("default") ? (
                             <img src={crop.attributes.main_image_path} alt="" className="w-full h-full object-cover" />
                          ) : (
                             <Leaf size={24} className="text-emerald-500" />
                          )}
                       </div>
                       <div className="flex flex-col">
                          <span className="text-white font-black text-sm">{crop.attributes.name}</span>
                          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-tighter">{crop.attributes.slug}</span>
                       </div>
                    </div>
                    <button 
                       onClick={() => handleAddPlant(crop)} 
                       className="w-12 h-12 rounded-xl bg-emerald-500 text-white flex items-center justify-center hover:bg-emerald-400 hover:scale-110 active:scale-90 transition-all shadow-lg shadow-emerald-500/20"
                       title={t.addPlant}
                    >
                       <Plus size={24} />
                    </button>
                 </div>
              ))
           )}
        </div>
        
        <div className="p-6 bg-slate-950 border-t border-slate-800">
           <div className="flex items-start gap-4 p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20">
              <Info size={20} className="text-blue-500 mt-1 flex-shrink-0" />
              <p className="text-[11px] text-blue-400 font-medium leading-relaxed">
                 Harita üzerinde istediğiniz noktaya tıklayarak koordinatları belirleyin veya yukarıdaki alanlara elle yazın. Ardından eklemek istediğiniz bitkinin yanındaki + butonuna basın.
              </p>
           </div>
        </div>
      </div>
    </>
  );
}
