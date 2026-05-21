import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Plus, Trash2, Search, Leaf, Sprout, ChevronDown, ChevronUp } from 'lucide-react';
import { CLOUD_URL } from '../config';

export default function ResourceList({ type, token, currentCoords, onUpdate, isDarkMode }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [newItem, setNewItem] = useState({ name: '', slug: 'strawberry', x: 0, y: 0, z: 0 });

  const isPlant = type === 'Plant';
  const themeColor = isPlant ? 'text-emerald-500' : 'text-red-500';
  const bgColor = isPlant ? 'bg-emerald-500/10' : 'bg-red-500/10';
  const btnColor = isPlant ? 'bg-emerald-500' : 'bg-red-500';

  const fetchData = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await axios.get(`${CLOUD_URL}/api/points`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setItems(res.data.filter(p => p.pointer_type === type).reverse());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [token, type]);

  useEffect(() => {
    if (currentCoords) {
      setNewItem(prev => ({ ...prev, x: Math.round(currentCoords.x), y: Math.round(currentCoords.y), z: Math.round(currentCoords.z) }));
    }
  }, [currentCoords]);

  const handleDelete = async (id) => {
    if (!window.confirm("Silmek istediğinize emin misiniz?")) return;
    try {
      await axios.delete(`${CLOUD_URL}/api/points/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setItems(prev => prev.filter(p => p.id !== id));
      if (onUpdate) onUpdate();
    } catch (err) {
      alert("Hata: Silinemedi.");
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        pointer_type: type,
        name: newItem.name || (isPlant ? newItem.slug : 'Yabani Ot'),
        x: Number(newItem.x),
        y: Number(newItem.y),
        z: Number(newItem.z),
        radius: isPlant ? 50 : 35
      };
      if (isPlant) payload.openfarm_slug = newItem.slug;

      const res = await axios.post(`${CLOUD_URL}/api/points`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setItems(prev => [res.data, ...prev]);
      setShowAddForm(false);
      setNewItem({ ...newItem, name: '' });
      if (onUpdate) onUpdate();
    } catch (err) {
      alert("Hata: Eklenemedi.");
    }
  };

  const filtered = items.filter(p => 
    (p.name || p.openfarm_slug || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className={`flex flex-col border rounded-[32px] overflow-hidden transition-all shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'}`}>
      <div 
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-5 flex items-center justify-between cursor-pointer hover:bg-black/5 transition-colors"
      >
        <div className="flex items-center gap-4">
          <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${bgColor} ${themeColor}`}>
            {isPlant ? <Leaf size={20} /> : <Sprout size={20} />}
          </div>
          <div>
            <h3 className="font-black text-xs uppercase tracking-widest">{isPlant ? 'BİTKİLER' : 'YABANİ OTLAR'}</h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase">{items.length} VARLIK</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
            <button 
              onClick={(e) => { e.stopPropagation(); setShowAddForm(!showAddForm); if(!isExpanded) setIsExpanded(true); }} 
              className={`p-2 rounded-xl text-white shadow-lg transition-all hover:scale-110 ${btnColor}`}
            >
                <Plus size={16} />
            </button>
            {isExpanded ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />}
        </div>
      </div>

      {isExpanded && (
        <div className="p-5 pt-0 flex flex-col h-[380px]">
          {showAddForm && (
            <form onSubmit={handleAdd} className={`p-4 rounded-3xl mb-4 border animate-in slide-in-from-top duration-200 ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100'}`}>
               <div className="grid grid-cols-2 gap-3 mb-3">
                  <div className="col-span-2">
                    <input type="text" value={newItem.name} onChange={e => setNewItem({...newItem, name: e.target.value})} className={`w-full p-2.5 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} placeholder="İsim..." />
                  </div>
                  {isPlant && (
                    <div className="col-span-2">
                        <input type="text" value={newItem.slug} onChange={e => setNewItem({...newItem, slug: e.target.value})} className={`w-full p-2.5 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} placeholder="OpenFarm Slug" />
                    </div>
                  )}
                  <input type="number" value={newItem.x} onChange={e => setNewItem({...newItem, x: e.target.value})} className={`w-full p-2.5 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} placeholder="X" />
                  <input type="number" value={newItem.y} onChange={e => setNewItem({...newItem, y: e.target.value})} className={`w-full p-2.5 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} placeholder="Y" />
               </div>
               <button type="submit" className={`w-full py-2.5 rounded-xl text-[10px] font-black uppercase text-white shadow-lg ${btnColor}`}>KAYDET</button>
            </form>
          )}

          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input 
                type="text" 
                placeholder="Ara..." 
                value={search} 
                onChange={e => setSearch(e.target.value)}
                className={`w-full pl-9 pr-4 py-2.5 rounded-xl text-xs outline-none border transition-all ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-100'}`}
            />
          </div>

          <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar" style={{ scrollbarWidth: 'thin' }}>
            {loading && items.length === 0 ? (
              <div className="text-center p-4 text-[10px] text-slate-500 italic">Yükleniyor...</div>
            ) : filtered.length === 0 ? (
              <div className="text-center p-4 text-[10px] text-slate-500 italic">Kayıt yok.</div>
            ) : (
              <div className="flex flex-col gap-2">
                {filtered.map(item => (
                  <div key={item.id} className={`group p-3 rounded-2xl border flex items-center justify-between transition-all ${isDarkMode ? 'bg-slate-800 border-transparent hover:border-slate-700' : 'bg-slate-50 border-transparent hover:border-slate-100'}`}>
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="text-xs">{isPlant ? '🌿' : '🍄'}</div>
                      <div className="overflow-hidden">
                        <h4 className="text-[11px] font-bold truncate">{item.name || item.openfarm_slug || 'İsimsiz'}</h4>
                        <p className="text-[9px] text-slate-500 font-mono italic">({Math.round(item.x)}, {Math.round(item.y)})</p>
                      </div>
                    </div>
                    <button 
                      onClick={(e) => {e.stopPropagation(); handleDelete(item.id);}}
                      className="w-7 h-7 rounded-lg bg-red-500/10 text-red-500 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all hover:bg-red-500 hover:text-white"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
