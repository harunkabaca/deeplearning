import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Search, Trash2, Plus } from 'lucide-react';
import { CLOUD_URL } from '../../config';

export default function WeedsPanel({ isOpen, onClose, token, onWeedsChanged, currentCoords, isFloating = false, t }) {
  const [weeds, setWeeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWeed, setNewWeed] = useState({ name: '', x: 0, y: 0, z: 0 });

  const fetchWeeds = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await axios.get(`${CLOUD_URL}/api/points`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setWeeds(res.data.filter(p => p.pointer_type === 'Weed'));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
        fetchWeeds();
        if (currentCoords) {
            setNewWeed(prev => ({ ...prev, x: Math.round(currentCoords.x), y: Math.round(currentCoords.y), z: Math.round(currentCoords.z) }));
        }
    }
  }, [isOpen, token]); // currentCoords bağımlılığını kaldırdık

  const handleDelete = async (id) => {
    if (!window.confirm(t.deleteConfirm)) return;
    try {
      await axios.delete(`${CLOUD_URL}/api/points/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setWeeds(prev => prev.filter(w => w.id !== id));
      if (onWeedsChanged) onWeedsChanged();
    } catch (err) {
      alert(`${t.error}`);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        pointer_type: 'Weed',
        name: newWeed.name || t.weeds,
        x: Number(newAddX || newWeed.x), // Fallback to form or auto-filled
        y: Number(newAddY || newWeed.y),
        z: Number(newAddZ || newWeed.z),
        radius: 35
      };
      // Wait, let's keep it simple and just use the newWeed state
      const res = await axios.post(`${CLOUD_URL}/api/points`, {
        pointer_type: 'Weed',
        name: newWeed.name || t.weeds,
        x: Number(newWeed.x),
        y: Number(newWeed.y),
        z: Number(newWeed.z),
        radius: 35
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setWeeds(prev => [res.data, ...prev]);
      setShowAddForm(false);
      setNewWeed({ name: '', x: Number(newWeed.x), y: Number(newWeed.y), z: Number(newWeed.z) });
      if (onWeedsChanged) onWeedsChanged();
    } catch (err) {
      alert(`${t.error}`);
    }
  };

  if (!isOpen) return null;

  const filteredWeeds = weeds.filter(w => 
    (w.name || w.pointer_type).toLowerCase().includes(search.toLowerCase())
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
              <h2 className="text-white text-2xl font-bold" style={{ fontFamily: 'Georgia, serif' }}>{t.weeds}</h2>
           </div>
           <button onClick={() => setShowAddForm(!showAddForm)} className="bg-red-500 hover:bg-red-600 text-white p-2 rounded-xl transition-all shadow-lg shadow-red-500/20">
              <Plus size={20} />
           </button>
        </div>

        {showAddForm && (
            <div className="p-5 bg-[#2f1a1a] border-b border-[#4e2b2b] animate-in slide-in-from-top duration-200">
                <form onSubmit={handleAdd} className="flex flex-col gap-3">
                    <div>
                        <label className="text-[10px] font-bold text-gray-400 uppercase">{t.weedName}</label>
                        <input type="text" value={newWeed.name} onChange={e => setNewWeed({...newWeed, name: e.target.value})} className="w-full bg-[#1a291f] border border-[#4e2b2b] rounded p-2 text-white text-xs outline-none" placeholder="..." />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">X</label>
                            <input type="number" value={newWeed.x} onChange={e => setNewWeed({...newWeed, x: e.target.value})} className="w-full bg-[#1a291f] border border-[#4e2b2b] rounded p-2 text-white text-xs outline-none" />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">Y</label>
                            <input type="number" value={newWeed.y} onChange={e => setNewWeed({...newWeed, y: e.target.value})} className="w-full bg-[#1a291f] border border-[#4e2b2b] rounded p-2 text-white text-xs outline-none" />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold text-gray-400 uppercase">Z</label>
                            <input type="number" value={newWeed.z} onChange={e => setNewWeed({...newWeed, z: e.target.value})} className="w-full bg-[#1a291f] border border-[#4e2b2b] rounded p-2 text-white text-xs outline-none" />
                        </div>
                    </div>
                    <button type="submit" className="w-full bg-red-500 py-3 rounded-xl text-[11px] font-black uppercase text-white hover:bg-red-600 transition-all mt-2">{t.addWeed}</button>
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
           ) : filteredWeeds.length === 0 ? (
              <div className="p-8 text-center text-gray-500 font-bold text-sm">{t.noData}</div>
           ) : (
              filteredWeeds.map(weed => (
                 <div key={weed.id} className="group px-5 py-3 border-b border-[#2b3f32] flex items-center justify-between hover:bg-[#24362a] transition-colors cursor-pointer">
                    <div className="flex items-center gap-4">
                       <div className="w-8 h-8 rounded-full border border-red-500/50 bg-red-950 flex items-center justify-center text-xs shadow-sm">
                          🍄
                       </div>
                       <span className="text-gray-200 font-bold text-sm">{weed.name || t.weeds}</span>
                    </div>
                    <div className="flex items-center gap-3">
                       <button onClick={(e) => { e.stopPropagation(); handleDelete(weed.id); }} className="w-8 h-8 rounded-xl bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white flex items-center justify-center transition-all">
                          <Trash2 size={16} />
                       </button>
                       <span className="text-[10px] text-gray-500 font-mono w-24 text-right italic">
                          ({Math.round(weed.x)}, {Math.round(weed.y)})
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
