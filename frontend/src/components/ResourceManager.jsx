import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Leaf, Sprout, Plus, Trash2, Search, RefreshCw } from 'lucide-react';
import { CLOUD_URL } from '../config';

export default function ResourceManager({ token, currentCoords, onUpdate, isDarkMode }) {
  const [activeTab, setActiveTab] = useState('plants'); // 'plants' or 'weeds'
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newItem, setNewItem] = useState({ name: '', slug: 'strawberry', x: 0, y: 0, z: 0 });

  const c_bg = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100';
  const c_inner = isDarkMode ? 'bg-slate-800' : 'bg-slate-50';

  const fetchData = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await axios.get(`${CLOUD_URL}/api/points`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const type = activeTab === 'plants' ? 'Plant' : 'Weed';
      setData(res.data.filter(p => p.pointer_type === type).reverse());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [activeTab, token]);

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
      setData(prev => prev.filter(p => p.id !== id));
      if (onUpdate) onUpdate();
    } catch (err) {
      alert("Hata: Silinemedi.");
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const isPlant = activeTab === 'plants';
      const payload = {
        pointer_type: isPlant ? 'Plant' : 'Weed',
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
      setData(prev => [res.data, ...prev]);
      setShowAddForm(false);
      setNewItem({ ...newItem, name: '' });
      if (onUpdate) onUpdate();
    } catch (err) {
      alert("Hata: Eklenemedi.");
    }
  };

  const filtered = data.filter(p => 
    (p.name || p.openfarm_slug || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className={`p-6 rounded-[40px] border shadow-sm h-full flex flex-col ${c_bg}`}>
      <div className="flex items-center justify-between mb-6">
        <div className="flex gap-2 p-1 bg-slate-950/5 rounded-2xl">
          <button 
            onClick={() => {setActiveTab('plants'); setShowAddForm(false);}}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${activeTab === 'plants' ? 'bg-emerald-500 text-white shadow-lg' : 'text-slate-400'}`}
          >
            <Leaf size={14} /> Bitkiler
          </button>
          <button 
            onClick={() => {setActiveTab('weeds'); setShowAddForm(false);}}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${activeTab === 'weeds' ? 'bg-red-500 text-white shadow-lg' : 'text-slate-400'}`}
          >
            <Sprout size={14} /> Otlar
          </button>
        </div>
        <div className="flex gap-2">
            <button onClick={fetchData} className="p-2 text-slate-400 hover:text-emerald-500 transition-colors">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button onClick={() => setShowAddForm(!showAddForm)} className={`p-2 rounded-xl transition-all ${activeTab === 'plants' ? 'bg-emerald-500 shadow-emerald-500/20' : 'bg-red-500 shadow-red-500/20'} text-white shadow-lg`}>
                <Plus size={16} />
            </button>
        </div>
      </div>

      {showAddForm && (
        <form onSubmit={handleAdd} className={`p-4 rounded-3xl mb-6 border animate-in slide-in-from-top duration-200 ${c_inner} ${activeTab === 'plants' ? 'border-emerald-500/20' : 'border-red-500/20'}`}>
           <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="col-span-2">
                <label className="text-[9px] font-black text-slate-500 uppercase ml-1">İsim / Tür</label>
                <input type="text" value={newItem.name} onChange={e => setNewItem({...newItem, name: e.target.value})} className={`w-full p-3 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} placeholder={activeTab === 'plants' ? "Örn: Domates" : "Örn: Karahindiba"} />
              </div>
              {activeTab === 'plants' && (
                <div className="col-span-2">
                    <label className="text-[9px] font-black text-slate-500 uppercase ml-1">OpenFarm Slug</label>
                    <input type="text" value={newItem.slug} onChange={e => setNewItem({...newItem, slug: e.target.value})} className={`w-full p-3 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} />
                </div>
              )}
              <div>
                <label className="text-[9px] font-black text-slate-500 uppercase ml-1">X</label>
                <input type="number" value={newItem.x} onChange={e => setNewItem({...newItem, x: e.target.value})} className={`w-full p-3 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} />
              </div>
              <div>
                <label className="text-[9px] font-black text-slate-500 uppercase ml-1">Y</label>
                <input type="number" value={newItem.y} onChange={e => setNewItem({...newItem, y: e.target.value})} className={`w-full p-3 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-100'}`} />
              </div>
           </div>
           <button type="submit" className={`w-full py-3 rounded-xl text-[10px] font-black uppercase text-white shadow-lg transition-all ${activeTab === 'plants' ? 'bg-emerald-500 shadow-emerald-500/20' : 'bg-red-500 shadow-red-500/20'}`}>
             {activeTab === 'plants' ? 'BİTKİ EKLE' : 'OT EKLE'}
           </button>
        </form>
      )}

      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
        <input 
            type="text" 
            placeholder="Ara..." 
            value={search} 
            onChange={e => setSearch(e.target.value)}
            className={`w-full pl-10 pr-4 py-3 rounded-2xl text-xs outline-none border transition-all ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white focus:border-emerald-500' : 'bg-slate-50 border-slate-100 focus:border-emerald-500'}`}
        />
      </div>

      <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar" style={{ scrollbarWidth: 'thin' }}>
        {loading && data.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full opacity-40 italic text-xs">Yükleniyor...</div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full opacity-40 italic text-xs">Sonuç bulunamadı.</div>
        ) : (
          <div className="flex flex-col gap-2">
            {filtered.map(item => (
              <div key={item.id} className={`group p-4 rounded-3xl border transition-all hover:scale-[1.02] flex items-center justify-between ${c_inner} border-transparent hover:border-emerald-500/30`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shadow-inner ${activeTab === 'plants' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'}`}>
                    {activeTab === 'plants' ? <Leaf size={16} /> : <Sprout size={16} />}
                  </div>
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-tight">{item.name || item.openfarm_slug || 'İsimsiz'}</h4>
                    <p className="text-[9px] text-slate-400 font-mono italic">({Math.round(item.x)}, {Math.round(item.y)})</p>
                  </div>
                </div>
                <button 
                  onClick={() => handleDelete(item.id)}
                  className="w-8 h-8 rounded-xl bg-red-500/10 text-red-500 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all hover:bg-red-500 hover:text-white"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
