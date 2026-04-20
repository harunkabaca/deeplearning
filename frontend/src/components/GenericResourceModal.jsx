import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { X, Loader2, Plus, Calendar as CalendarIcon, Save } from 'lucide-react';

export default function GenericResourceModal({ isOpen, onClose, title, endpoint, token, filterParam }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Yeni Event Ekleme State'leri
  const [isAdding, setIsAdding] = useState(false);
  const [executables, setExecutables] = useState({ sequences: [], regimens: [] });
  const [formData, setFormData] = useState({ start_time: '', executable_id: '', executable_type: 'Sequence' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = useCallback(() => {
    if (!token || !endpoint) return;
    setLoading(true);
    setError(null);
    
    axios.get(`https://my.farmbot.io${endpoint}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    .then(res => {
      let fetched = res.data;
      if (filterParam && Array.isArray(fetched)) {
         fetched = fetched.filter(item => {
           for (const key in filterParam) {
             const filterVal = filterParam[key];
             if (Array.isArray(filterVal)) {
                 if (!filterVal.includes(item[key])) return false;
             } else {
                 if (item[key] !== filterVal) return false;
             }
           }
           return true;
         });
      }
      setData(Array.isArray(fetched) ? fetched : [fetched]);
    })
    .catch(err => {
      console.error(err);
      setError("Veriler çekilirken FarmBot ile iletişimde hata oluştu.");
    })
    .finally(() => setLoading(false));
  }, [token, endpoint, filterParam]);

  useEffect(() => {
    if (isOpen) {
      if (isAdding) {
         setIsAdding(false); // Reset add state on fresh open
      }
      fetchData();
    }
  }, [isOpen, fetchData]);

  if (!isOpen) return null;

  const handleAddNew = () => {
    setIsAdding(true);
    setLoading(true);
    
    // O anki saati HTML datetime-local formatına çevirme (YYYY-MM-DDThh:mm)
    const now = new Date();
    // Offset düzeltmesi
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const initialTime = now.toISOString().slice(0, 16);

    Promise.all([
      axios.get('https://my.farmbot.io/api/sequences', { headers: { Authorization: `Bearer ${token}` } }),
      axios.get('https://my.farmbot.io/api/regimens', { headers: { Authorization: `Bearer ${token}` } })
    ]).then(([seqRes, regRes]) => {
      setExecutables({ sequences: seqRes.data, regimens: regRes.data });
      setFormData({
        start_time: initialTime,
        executable_id: seqRes.data.length > 0 ? seqRes.data[0].id : '',
        executable_type: 'Sequence'
      });
    }).catch(err => {
      console.error("Executables fetch failed:", err);
      // Even if it fails, maybe allow to show error on form
    }).finally(() => setLoading(false));
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!formData.start_time || !formData.executable_id) {
       alert("Lütfen önce görev ve tarih seçiniz.");
       return;
    }
    
    setIsSubmitting(true);
    // API Expects start_time as UTC ISO 8601 string implicitly parsed by FarmBot
    const payload = {
       start_time: new Date(formData.start_time).toISOString(),
       executable_id: Number(formData.executable_id),
       executable_type: formData.executable_type,
       time_unit: "never",
       repeat: 1
    };

    try {
      await axios.post(`https://my.farmbot.io/api/farm_events`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setIsAdding(false);
      fetchData(); // Listeyi yenile
    } catch (err) {
      console.error("Event creation failed", err);
      alert("Görev oluşturulamadı. FarmBot'tan ret cevabı geldi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderCard = (item, index) => {
    const itemName = item.name || item.pointer_type || item.type || item.device_id || `Kayıt #${item.id || index}`;
    
    if (endpoint === '/api/farm_events') {
      // Özel Farm Event Gösterimi
      const startDate = new Date(item.start_time).toLocaleString('tr-TR');
      return (
        <div key={item.id || index} className="bg-white p-5 rounded-[24px] border border-blue-100 flex flex-col gap-3 shadow-sm hover:shadow-md hover:border-blue-300 transition-all">
          <div className="flex items-center gap-2 border-b border-blue-50 pb-3">
             <CalendarIcon size={16} className="text-blue-500" />
             <h4 className="font-black text-slate-800 tracking-wide text-sm truncate" title={item.executable_type}>{item.executable_type} Görevi</h4>
          </div>
          <div className="text-sm font-bold text-slate-600 bg-slate-50 p-2 rounded-xl border border-slate-100 text-center">
            🕒 {startDate}
          </div>
          <div className="flex justify-between text-[11px] font-bold text-slate-400 px-1 mt-1">
            <span>ID: {item.id}</span>
            <span>Görev No: {item.executable_id}</span>
          </div>
        </div>
      );
    }

    // Normal Generic Card
    const hasCoordinates = item.x !== undefined || item.y !== undefined || item.z !== undefined;
    
    return (
      <div key={item.id || index} className="bg-white p-5 rounded-[24px] border border-slate-100 flex flex-col gap-3 shadow-sm hover:shadow-md hover:border-emerald-200 transition-all">
        <h4 className="font-black text-slate-800 tracking-wide text-sm border-b border-slate-100 pb-3 truncate" title={itemName}>{itemName}</h4>
        
        {hasCoordinates && (
          <div className="flex justify-between items-center bg-slate-50 p-2 rounded-xl text-xs font-mono font-bold text-slate-500 mb-1 border border-slate-100">
            {item.x !== undefined ? <span className="flex-1 text-center border-r border-slate-200">X:{item.x}</span> : null}
            {item.y !== undefined ? <span className="flex-1 text-center border-r border-slate-200">Y:{item.y}</span> : null}
            {item.z !== undefined ? <span className="flex-1 text-center">Z:{item.z}</span> : null}
          </div>
        )}

        <div className="text-xs text-slate-500 grid grid-cols-2 gap-x-3 gap-y-2">
           {Object.entries(item).map(([k, v]) => {
             if (['id', 'name', 'x', 'y', 'z', 'created_at', 'updated_at', 'meta', 'pointer_type', 'body'].includes(k)) return null;
             if (typeof v === 'object') return null; 
             if (v === null || v === '') return null;
             
             const valString = String(v);
             return (
               <div key={k} className="flex flex-col bg-slate-50 px-3 py-2 rounded-xl border border-slate-100/50">
                 <span className="font-bold text-[9px] uppercase tracking-wider text-slate-400 mb-1">{k.replace(/_/g, " ")}:</span>
                 <span className="font-bold text-slate-700 truncate" title={valString}>{valString}</span>
               </div>
             )
           })}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-6 lg:p-12">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md" onClick={onClose}></div>
      
      {/* Modal Container */}
      <div className="relative bg-slate-50 w-full max-w-6xl h-full max-h-[85vh] rounded-[48px] shadow-2xl flex flex-col animate-in zoom-in-95 duration-300 border border-white/20 overflow-hidden">
        
        {/* Header */}
        <div className="bg-white flex items-center justify-between p-6 px-8 border-b border-slate-100">
          <div>
            <h2 className="text-2xl font-black text-emerald-800 tracking-tight">{isAdding ? 'Yeni Görev Planla' : title}</h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <p className="text-[10px] text-slate-400 font-mono font-bold">GET https://my.farmbot.io{endpoint}</p>
            </div>
          </div>
          
          <div className="flex gap-4">
            {endpoint === '/api/farm_events' && !isAdding && (
              <button onClick={handleAddNew} className="flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3 px-5 rounded-3xl transition-all shadow-md hover:shadow-lg">
                <Plus size={20} /> Yeni Ekle
              </button>
            )}
            {isAdding && (
               <button onClick={() => setIsAdding(false)} className="flex items-center justify-center gap-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-3 px-5 rounded-3xl transition-all">
                İptal Et
               </button>
            )}
            <button onClick={onClose} className="p-4 bg-slate-50 hover:bg-red-50 hover:text-red-500 rounded-3xl transition-all text-slate-400 shadow-sm border border-slate-100">
              <X size={24} />
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-8 relative">
          {loading && !isSubmitting ? (
            <div className="h-full flex flex-col items-center justify-center text-emerald-600 gap-6">
              <Loader2 className="animate-spin" size={48} />
              <p className="font-black text-sm tracking-widest uppercase">Veriler Eşitleniyor...</p>
            </div>
          ) : error ? (
            <div className="h-full flex items-center justify-center">
              <div className="bg-red-50 border border-red-100 text-red-600 font-bold p-8 rounded-3xl max-w-md text-center shadow-sm">
                <p>{error}</p>
              </div>
            </div>
          ) : isAdding ? (
            // POST FORM EKRANI
            <div className="max-w-2xl mx-auto bg-white p-8 rounded-[32px] border border-slate-100 shadow-sm">
              <form onSubmit={handleFormSubmit} className="flex flex-col gap-6">
                 
                 <div className="flex flex-col gap-2">
                   <label className="text-[11px] font-black uppercase text-slate-400 tracking-widest ml-1">Görev Türü (Type)</label>
                   <select 
                      className="bg-slate-50 border border-slate-100 rounded-2xl p-4 font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={formData.executable_type} 
                      onChange={(e) => {
                         const type = e.target.value;
                         const list = type === 'Sequence' ? executables.sequences : executables.regimens;
                         setFormData({ ...formData, executable_type: type, executable_id: list.length > 0 ? list[0].id : '' });
                      }}
                    >
                      <option value="Sequence">Sequence (Sıralı İşlem)</option>
                      <option value="Regimen">Regimen (Uzun Süreli Plan)</option>
                   </select>
                 </div>

                 <div className="flex flex-col gap-2">
                   <label className="text-[11px] font-black uppercase text-slate-400 tracking-widest ml-1">Çalıştırılacak Görevi Seçin</label>
                   <select 
                      className="bg-slate-50 border border-slate-100 rounded-2xl p-4 font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={formData.executable_id} 
                      onChange={(e) => setFormData({ ...formData, executable_id: e.target.value })}
                      required
                    >
                      {formData.executable_type === 'Sequence' ? (
                          executables.sequences.length > 0 ? executables.sequences.map(seq => (
                            <option key={seq.id} value={seq.id}>{seq.name}</option>
                          )) : <option value="">(Sequence Bulunamadı)</option>
                      ) : (
                          executables.regimens.length > 0 ? executables.regimens.map(reg => (
                            <option key={reg.id} value={reg.id}>{reg.name}</option>
                          )) : <option value="">(Regimen Bulunamadı)</option>
                      )}
                   </select>
                 </div>

                 <div className="flex flex-col gap-2">
                   <label className="text-[11px] font-black uppercase text-slate-400 tracking-widest ml-1">Başlangıç Zamanı (Start Time)</label>
                   <input 
                      type="datetime-local" 
                      className="bg-slate-50 border border-slate-100 rounded-2xl p-4 font-mono font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={formData.start_time}
                      onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                      required
                   />
                 </div>

                 <button type="submit" disabled={isSubmitting} className="mt-4 bg-emerald-500 text-white font-black py-4 rounded-2xl hover:bg-emerald-600 transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50">
                    {isSubmitting ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />}
                    {isSubmitting ? 'KAYDEDİLİYOR...' : 'GÖREVİ KAYDET VE ZAMANLA'}
                 </button>

              </form>
            </div>
          ) : data.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400">
              <div className="w-32 h-32 mb-6 border-4 border-dashed border-slate-200 rounded-full flex items-center justify-center text-slate-200 font-black text-6xl">∅</div>
              <p className="font-bold text-lg text-slate-500">Kayıt Bulunamadı</p>
              <p className="text-sm mt-2">Bu uç noktadan dönen herhangi bir veri yok.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {data.map((item, idx) => renderCard(item, idx))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
