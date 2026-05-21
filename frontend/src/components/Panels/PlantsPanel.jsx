import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Search, Trash2, Plus, Leaf } from 'lucide-react';
import { CLOUD_URL } from '../../config';

export default function PlantsPanel({ isOpen, onClose, token, onPlantsChanged, currentCoords, isFloating = false, t, onPlantSelect }) {
  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPlant, setNewPlant] = useState({ name: '', slug: 'strawberry', x: 0, y: 0, z: 0 });

  const fetchPlants = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await axios.get(`${CLOUD_URL}/api/points`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPlants(res.data.filter(p => p.pointer_type === 'Plant'));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const getTranslatedName = (plant) => {
    const slug = (plant.openfarm_slug || "").toLowerCase();
    const name = (plant.name || "").toLowerCase();
    return t.plantNames[slug] || t.plantNames[name] || plant.name || plant.openfarm_slug;
  };

  useEffect(() => {
    if (isOpen) {
        fetchPlants();
        // Sadece panel İLK açıldığında koordinatları doldur, sürekli güncelleme (formu sıfırlamaz)
        if (currentCoords) {
            setNewPlant(prev => ({ 
              ...prev, 
              x: Math.round(currentCoords.x), 
              y: Math.round(currentCoords.y), 
              z: Math.round(currentCoords.z) 
            }));
        }
    }
  }, [isOpen, token]); // currentCoords bağımlılığını kaldırdık

  const handleDelete = async (id) => {
    if (!window.confirm(t.deleteConfirm)) return;
    try {
      await axios.delete(`${CLOUD_URL}/api/points/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPlants(prev => prev.filter(p => p.id !== id));
      if (onPlantsChanged) onPlantsChanged();
    } catch (err) {
      alert(`${t.error}`);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        pointer_type: 'Plant',
        name: newPlant.name || newPlant.slug,
        openfarm_slug: newPlant.slug,
        x: Number(newPlant.x),
        y: Number(newPlant.y),
        z: Number(newPlant.z),
        radius: 50
      };
      const res = await axios.post(`${CLOUD_URL}/api/points`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPlants(prev => [res.data, ...prev]);
      setShowAddForm(false);
      setNewPlant({ name: '', slug: 'strawberry', x: Number(newPlant.x), y: Number(newPlant.y), z: Number(newPlant.z) });
      if (onPlantsChanged) onPlantsChanged();
    } catch (err) {
      alert(`${t.error}`);
    }
  };

  if (!isOpen) return null;

  const filteredPlants = plants.filter(p => 
    (p.name || p.openfarm_slug || '').toLowerCase().includes(search.toLowerCase())
  );

  const containerStyle = isFloating 
    ? "relative h-full w-full bg-[#1a291f]/90 backdrop-blur-md shadow-2xl flex flex-col border-l border-[#3a4e40] font-sans"
    : "fixed inset-y-0 right-0 w-[420px] bg-[#1a291f] shadow-2xl z-[99999] flex flex-col border-l border-[#2b3f32] animate-in slide-in-from-right duration-300 font-sans";

  return (
    <>
      {!isFloating && <div className="fixed inset-0 z-[99998] bg-black/40 backdrop-blur-sm" onClick={onClose}></div>}
      <div className={containerStyle}>
        
        <div className="p-5 border-b border-[#2b3f32] flex items-center justify-between">
           <div className="flex items-center gap-3">
              <button onClick={onClose} className="text-white hover:text-emerald-400 transition-colors">
                 <X size={24} />
              </button>
              <h2 className="text-white text-2xl font-bold" style={{ fontFamily: 'Georgia, serif' }}>{t.plants}</h2>
           </div>
           <button onClick={() => setShowAddForm(!showAddForm)} className="bg-emerald-500 hover:bg-emerald-600 text-white p-2 rounded-xl transition-all shadow-lg shadow-emerald-500/20">
              <Plus size={20} />
           </button>
        </div>

        {showAddForm && (
            <div className="p-5 bg-[#24362a] border-b border-[#3a4e40] animate-in slide-in-from-top duration-200">
                <form onSubmit={handleAdd} className="flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">{t.plantName}</label>
                            <input type="text" value={newPlant.name} onChange={e => setNewPlant({...newPlant, name: e.target.value})} className="w-full bg-[#1a291f] border border-[#3a4e40] rounded p-2 text-white text-xs outline-none" placeholder="..." />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">{t.slugLabel}</label>
                            <input type="text" value={newPlant.slug} onChange={e => setNewPlant({...newPlant, slug: e.target.value})} className="w-full bg-[#1a291f] border border-[#3a4e40] rounded p-2 text-white text-xs outline-none" />
                        </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">X</label>
                            <input type="number" value={newPlant.x} onChange={e => setNewPlant({...newPlant, x: e.target.value})} className="w-full bg-[#1a291f] border border-[#3a4e40] rounded p-2 text-white text-xs outline-none" />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">Y</label>
                            <input type="number" value={newPlant.y} onChange={e => setNewPlant({...newPlant, y: e.target.value})} className="w-full bg-[#1a291f] border border-[#3a4e40] rounded p-2 text-white text-xs outline-none" />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">Z</label>
                            <input type="number" value={newPlant.z} onChange={e => setNewPlant({...newPlant, z: e.target.value})} className="w-full bg-[#1a291f] border border-[#3a4e40] rounded p-2 text-white text-xs outline-none" />
                        </div>
                    </div>
                    <button type="submit" className="w-full bg-emerald-500 py-3 rounded-xl text-[11px] font-black uppercase text-white hover:bg-emerald-600 transition-all mt-2">{t.addPlant}</button>
                </form>
            </div>
        )}

        <div className="p-4 border-b border-[#2b3f32]">
           <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input 
                 type="text" 
                 placeholder={t.searchPlaceholder} 
                 value={search}
                 onChange={(e) => setSearch(e.target.value)}
                 className="w-full bg-transparent border-b border-gray-600 focus:border-emerald-500 text-white pl-10 py-2 outline-none text-sm placeholder:text-gray-500 transition-colors"
              />
           </div>
        </div>

        <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
           {loading ? (
              <div className="p-8 text-center text-gray-500 font-bold text-sm">{t.loadingData}</div>
           ) : filteredPlants.length === 0 ? (
              <div className="p-8 text-center text-gray-500 font-bold text-sm">{t.noData}</div>
           ) : (
              filteredPlants.map(plant => (
                 <div key={plant.id} onClick={() => onPlantSelect && onPlantSelect(plant)} className="group px-5 py-4 border-b border-[#2b3f32] flex items-center justify-between hover:bg-[#24362a] transition-colors cursor-pointer">
                    <div className="flex items-center gap-4">
                       <div className="w-10 h-10 rounded-2xl border border-emerald-500/30 bg-[#24362a] flex items-center justify-center text-lg shadow-inner">
                          <Leaf size={18} className="text-emerald-500" />
                       </div>
                       <div className="flex flex-col">
                          <span className="text-gray-200 font-bold text-sm">{getTranslatedName(plant)}</span>
                          <span className="text-[10px] text-gray-500 italic uppercase">{plant.openfarm_slug}</span>
                       </div>
                    </div>
                    <div className="flex items-center gap-3">
                       <button onClick={(e) => { e.stopPropagation(); handleDelete(plant.id); }} className="w-8 h-8 rounded-xl bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white flex items-center justify-center transition-all">
                          <Trash2 size={16} />
                       </button>
                       <span className="text-[10px] text-gray-500 font-mono w-24 text-right italic">
                          ({Math.round(plant.x)}, {Math.round(plant.y)})
                       </span>
                    </div>
                 </div>
              ))
           )}
        </div>
      </div>
    </>
  );
}
