import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { X, Loader2, Plus, Calendar as CalendarIcon, Save, Trash2, Play, Settings2, Scan } from 'lucide-react';
import { CLOUD_URL, API_BASE } from '../config';
import SequenceEditor from './SequenceEditor';

const PRESETS = [
  {
    name: 'Bitkiyi Sula', color: 'blue', emoji: '💧',
    desc: 'Sulama pinini aç, 5 sn bekle, kapat.',
    body: [
      { kind: 'write_pin', args: { pin_number: 9, pin_value: 1, pin_mode: 0 }, body: [] },
      { kind: 'wait',      args: { milliseconds: 5000 }, body: [] },
      { kind: 'write_pin', args: { pin_number: 9, pin_value: 0, pin_mode: 0 }, body: [] },
      { kind: 'send_message', args: { message: 'Sulama tamamlandı.', message_type: 'success' },
        body: [{ kind: 'channel', args: { channel_name: 'toast' } }] },
    ],
  },
  {
    name: 'Eve Git', color: 'green', emoji: '🏠',
    desc: 'Tüm eksenlerde sıfır noktasına dön.',
    body: [
      { kind: 'find_home',    args: { axis: 'all', speed: 50 }, body: [] },
      { kind: 'send_message', args: { message: 'Robot eve döndü.', message_type: 'info' },
        body: [{ kind: 'channel', args: { channel_name: 'toast' } }] },
    ],
  },
  {
    name: 'Konum Tara', color: 'purple', emoji: '📍',
    desc: 'Belirtilen koordinata git ve bekle.',
    body: [
      { kind: 'move_absolute', args: { location: { kind: 'coordinate', args: { x: 0, y: 0, z: 0 } }, offset: { kind: 'coordinate', args: { x: 0, y: 0, z: 0 } }, speed: 100 }, body: [] },
      { kind: 'wait',          args: { milliseconds: 2000 }, body: [] },
      { kind: 'send_message',  args: { message: 'Konuma ulaşıldı.', message_type: 'success' },
        body: [{ kind: 'channel', args: { channel_name: 'toast' } }] },
    ],
  },
  {
    name: 'Tamamını Sula', color: 'blue', emoji: '🌧️',
    desc: 'Eve git, sula, tekrar eve dön.',
    body: [
      { kind: 'find_home',    args: { axis: 'all', speed: 50 }, body: [] },
      { kind: 'move_absolute',args: { location: { kind: 'coordinate', args: { x: 100, y: 100, z: 0 } }, offset: { kind: 'coordinate', args: { x: 0, y: 0, z: 0 } }, speed: 100 }, body: [] },
      { kind: 'write_pin',    args: { pin_number: 9, pin_value: 1, pin_mode: 0 }, body: [] },
      { kind: 'wait',         args: { milliseconds: 3000 }, body: [] },
      { kind: 'write_pin',    args: { pin_number: 9, pin_value: 0, pin_mode: 0 }, body: [] },
      { kind: 'find_home',    args: { axis: 'all', speed: 50 }, body: [] },
    ],
  },
  {
    name: 'Işığı Aç', color: 'yellow', emoji: '💡',
    desc: 'Işık pinini aç ve bildirim gönder.',
    body: [
      { kind: 'write_pin',    args: { pin_number: 8, pin_value: 1, pin_mode: 0 }, body: [] },
      { kind: 'send_message', args: { message: 'Işık açıldı.', message_type: 'info' },
        body: [{ kind: 'channel', args: { channel_name: 'toast' } }] },
    ],
  },
  {
    name: 'Vakum Aç', color: 'orange', emoji: '🌀',
    desc: 'Vakum pinini aç ve 2 sn bekle.',
    body: [
      { kind: 'write_pin', args: { pin_number: 10, pin_value: 1, pin_mode: 0 }, body: [] },
      { kind: 'wait',      args: { milliseconds: 2000 }, body: [] },
    ],
  },
  {
    name: 'Kalibrasyon', color: 'red', emoji: '🔧',
    desc: 'Tüm eksenleri sıfırla ve kalibre et.',
    body: [
      { kind: 'find_home',    args: { axis: 'x', speed: 50 }, body: [] },
      { kind: 'find_home',    args: { axis: 'y', speed: 50 }, body: [] },
      { kind: 'find_home',    args: { axis: 'z', speed: 50 }, body: [] },
      { kind: 'send_message', args: { message: 'Kalibrasyon tamamlandı.', message_type: 'success' },
        body: [{ kind: 'channel', args: { channel_name: 'toast' } }] },
    ],
  },
  {
    name: 'Boş Başla', color: 'gray', emoji: '➕',
    desc: 'Sıfırdan kendi komutunu oluştur.',
    body: [],
  },
];

export default function GenericResourceModal({ isOpen, onClose, title, endpoint, token, filterParam, t }) {
  const [data,        setData]        = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState(null);
  const [isAdding,    setIsAdding]    = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [formData,    setFormData]    = useState({ start_time: '', executable_id: '', executable_type: 'Sequence' });
  const [selectedIds, setSelectedIds] = useState([]);
  const [isSelectionMode, setIsSelectionMode] = useState(false);

  const fetchData = useCallback(() => {
    if (!token || !endpoint) {
      setLoading(false);
      setError("Bağlantı hatası: Token bulunamadı.");
      return;
    }
    setLoading(true);
    setError(null);
    axios.get(`${CLOUD_URL}${endpoint}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        let filtered = res.data;
        if (filterParam) filtered = filtered.filter(item => item[filterParam] === true);
        setData(filtered);
      })
      .catch(err => {
        console.error("Fetch error:", err);
        setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [token, endpoint, filterParam]);

  useEffect(() => { 
    if (isOpen) {
      fetchData(); 
    } else {
      setEditingItem(null);
      setIsAdding(false);
      setExpandedId(null);
      setSelectedIds([]);
      setIsSelectionMode(false);
    }
  }, [isOpen, fetchData]);

  const handleDelete = async (id) => {
    if (!window.confirm("Bu kaydı silmek istediğinizden emin misiniz?")) return;
    try {
      await axios.delete(`${CLOUD_URL}${endpoint}/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      fetchData();
      setSelectedIds(prev => prev.filter(selectedId => selectedId !== id));
    } catch { alert(t.error); }
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`${selectedIds.length} adet kaydı silmek istediğinize emin misiniz?`)) return;
    try {
      setIsSubmitting(true);
      await Promise.all(selectedIds.map(id => 
        axios.delete(`${CLOUD_URL}${endpoint}/${id}`, { headers: { Authorization: `Bearer ${token}` } })
      ));
      setSelectedIds([]);
      fetchData();
    } catch (err) {
      alert("Toplu silme işleminde bir hata oluştu!");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateSequence = async (preset) => {
    setIsSubmitting(true);
    try {
      const payload = { name: preset.name, color: preset.color || 'gray', body: preset.body || [] };
      const res = await axios.post(`${CLOUD_URL}/api/sequences`, payload, { headers: { Authorization: `Bearer ${token}` } });
      setIsAdding(false);
      await fetchData();
      setEditingItem(res.data);
    } catch (err) {
      console.error('Sequence creation failed:', err.response?.data || err);
      alert(`Komut oluşturulamadı!`);
    } finally { setIsSubmitting(false); }
  };

  const handleUpdateSequence = async (updated) => {
    setIsSubmitting(true);
    try {
      const res = await axios.put(`${CLOUD_URL}/api/sequences/${updated.id}`, updated, { headers: { Authorization: `Bearer ${token}` } });
      setEditingItem(res.data);
      fetchData();
      alert("Kaydedildi! ✅");
    } catch { alert(t.error); }
    finally { setIsSubmitting(false); }
  };

  const handleRunSequence = async (item) => {
    if (!item.body || item.body.length === 0) { alert("Bu komut boş!"); return; }
    const url = `${API_BASE}/control/execute_sequence/${item.id}`;
    try {
      await axios.post(url, {}, { headers: { Authorization: `Bearer ${token}` } });
      alert('Komut robot kuyruğuna gönderildi! 🚀');
    } catch (err) { alert(`Hata: ${err.message}`); }
  };

  const handleRunTreatment = async (sequenceId) => {
    try {
      await axios.post(`${API_BASE}/control/execute_sequence/${sequenceId}`, {}, { headers: { Authorization: `Bearer ${token}` } });
      alert('AI Tedavi reçetesi robota gönderildi! 🚀');
    } catch (err) { alert(`Hata: ${err.message}`); }
  };

  const handleAnalyzeImage = async (item) => {
    setLoading(true);
    try {
      await axios.post(`${CLOUD_URL}/api/images/${item.id}/analyze`, {}, { headers: { Authorization: `Bearer ${token}` } });
      await fetchData(); // Refresh data to get the new analysis
    } catch (err) {
      alert(`Analiz hatası: ${err.message}`);
      setLoading(false);
    }
  };

  const renderCard = (item, index) => {
    const itemName = item.name || item.pointer_type || `Kayıt #${item.id || index}`;

    if (endpoint === '/api/sequences') {
      const createdAt = new Date(item.created_at).toLocaleDateString('tr-TR');
      const isSelected = selectedIds.includes(item.id);
      return (
        <div key={item.id || index} 
          onClick={() => setExpandedId(item.id)}
          className={`group px-5 py-3.5 rounded-[22px] border flex items-center gap-4 shadow-sm hover:shadow-md transition-all cursor-pointer relative ${isSelected ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-slate-100 hover:border-emerald-200'}`}
        >
          {isSelectionMode && (
            <div className="flex items-center justify-center z-10" onClick={(e) => e.stopPropagation()}>
              <input 
                type="checkbox" 
                checked={isSelected}
                onChange={(e) => {
                  if (e.target.checked) setSelectedIds(prev => [...prev, item.id]);
                  else setSelectedIds(prev => prev.filter(id => id !== item.id));
                }}
                className="w-5 h-5 rounded border-slate-300 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
              />
            </div>
          )}
          <div className={`w-2 h-8 rounded-full bg-${item.color || 'gray'}-400 flex-shrink-0`} />
          <div className="flex-1 min-w-0">
            <h4 className="font-black text-slate-800 text-sm truncate uppercase tracking-tight">{itemName}</h4>
            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none block mt-0.5">{item.body?.length || 0} ADIM</span>
          </div>
          <div className="flex flex-col items-end gap-1">
             <div className="flex gap-1.5 opacity-0 group-hover:opacity-100 transition-all">
                <button onClick={(e) => { e.stopPropagation(); handleRunSequence(item); }} className="p-2 text-emerald-500 bg-emerald-50 hover:bg-emerald-500 hover:text-white rounded-xl transition-all"><Play size={14} fill="currentColor" /></button>
                <button onClick={(e) => { e.stopPropagation(); setEditingItem(item); }} className="p-2 text-blue-500 bg-blue-50 hover:bg-blue-500 hover:text-white rounded-xl transition-all"><Settings2 size={14} /></button>
                <button onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }} className="p-2 text-slate-300 bg-slate-50 hover:bg-red-500 hover:text-white rounded-xl transition-all"><Trash2 size={14} /></button>
             </div>
             <span className="text-[8px] font-black text-slate-300 uppercase tracking-tighter">{createdAt}</span>
          </div>
        </div>
      );
    }

    if (endpoint === '/api/farm_events') {
      const startDate = new Date(item.start_time).toLocaleString();
      return (
        <div key={item.id || index} className="group bg-white p-5 rounded-[24px] border border-blue-100 flex flex-col gap-3 shadow-sm hover:shadow-md hover:border-blue-300 transition-all relative">
          <button onClick={() => handleDelete(item.id)} className="absolute top-4 right-4 p-2 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"><Trash2 size={16} /></button>
          <div className="flex items-center gap-2 border-b border-blue-50 pb-3 pr-8">
            <CalendarIcon size={16} className="text-blue-500" />
            <h4 className="font-black text-slate-800 text-sm truncate uppercase tracking-tight">{item.executable_type === 'Sequence' ? 'Komut' : 'Rejim'}</h4>
          </div>
          <div className="text-[11px] font-black text-blue-600 bg-blue-50/50 p-2.5 rounded-xl border border-blue-100/50 text-center uppercase tracking-wider">🕒 {startDate}</div>
        </div>
      );
    }

    if (endpoint === '/api/images') {
      return (
        <div key={item.id || index} 
             onClick={() => setSelectedImage(item)}
             className="group bg-slate-900 p-2 rounded-[24px] border border-slate-700 flex flex-col gap-2 shadow-lg relative overflow-hidden h-[240px] cursor-pointer">
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent z-10" />
          <img src={item.url || 'https://images.unsplash.com/photo-1591857177580-dc82b9ac4e1e?auto=format&fit=crop&w=400&q=80'} alt="plant" className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:scale-105 transition-transform duration-500" />
          
          <button onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }} className="absolute top-4 right-4 p-2 bg-black/40 backdrop-blur-md text-white/50 hover:text-red-500 rounded-full opacity-0 group-hover:opacity-100 transition-all z-20"><Trash2 size={14} /></button>
          
          <div className="mt-auto relative z-20 p-4">
            <h4 className="font-black text-white text-sm truncate uppercase tracking-tight drop-shadow-md mb-2">{itemName}</h4>
            
            {item.analysis_result ? (
              <div className="flex flex-col gap-1 bg-black/60 backdrop-blur-md p-3 rounded-xl border border-white/10">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">TEŞHİS</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${item.analysis_result.includes('Healthy') ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>{item.analysis_result}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">GÜVEN</span>
                  <span className="text-[10px] font-black text-white">{item.confidence_score}%</span>
                </div>
                {item.treatment_sequence_id && !item.analysis_result.includes('Healthy') && (
                  <button onClick={(e) => { e.stopPropagation(); handleRunTreatment(item.treatment_sequence_id); }} className="mt-2 w-full bg-blue-500/90 hover:bg-blue-400 text-white py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-lg flex items-center justify-center gap-1">
                    💊 Tedaviyi Uygula
                  </button>
                )}
              </div>
            ) : (
              <button onClick={() => handleAnalyzeImage(item)} className="w-full bg-emerald-500/90 backdrop-blur-md text-white py-3 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-emerald-400 transition-all flex items-center justify-center gap-2 shadow-lg">
                <Scan size={14} /> Yapay Zeka Analizi
              </button>
            )}
          </div>
        </div>
      );
    }

    const hasCoords = item.x !== undefined || item.y !== undefined || item.z !== undefined;
    return (
      <div key={item.id || index} className="group bg-white p-5 rounded-[24px] border border-slate-100 flex flex-col gap-3 shadow-sm hover:shadow-md hover:border-emerald-200 transition-all relative">
        <div className="flex justify-between items-start border-b border-slate-100 pb-3 gap-2">
          <h4 className="font-black text-slate-800 text-sm truncate pr-2 uppercase tracking-tight">{itemName}</h4>
          <button onClick={() => handleDelete(item.id)} className="p-1.5 text-slate-200 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={14} /></button>
        </div>
        {hasCoords && (
          <div className="flex justify-between items-center bg-slate-50/80 p-2.5 rounded-xl text-[10px] font-black text-slate-500 border border-slate-100 uppercase tracking-widest">
            <span className="flex-1 text-center border-r border-slate-200">X: {item.x}</span>
            <span className="flex-1 text-center border-r border-slate-200">Y: {item.y}</span>
            <span className="flex-1 text-center">Z: {item.z}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    isOpen ? (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 md:p-10 font-sans" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-md transition-opacity duration-500" />
      
      <div className="relative w-full max-w-7xl h-[85vh] bg-white/90 backdrop-blur-xl rounded-[40px] shadow-2xl border border-white/50 flex flex-col overflow-hidden animate-in zoom-in-95 duration-300" onClick={(e) => e.stopPropagation()}>
        
        {/* Header */}
        <div className="flex items-center justify-between p-8 border-b border-slate-100 flex-shrink-0 z-[160]">
          <div>
            <h2 className="text-3xl font-black text-slate-800 tracking-tight">{title}</h2>
            <div className="flex items-center gap-2 mt-1">
              <div className={`w-2 h-2 rounded-full ${loading ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{loading ? 'Senkronize Ediliyor...' : 'Bağlı ve Hazır'}</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {!loading && endpoint === '/api/sequences' && (
              <>
                {isSelectionMode ? (
                  <>
                    <div className="flex items-center gap-2 mr-2 bg-slate-50 px-4 py-3.5 rounded-2xl border border-slate-100 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => {
                      if (selectedIds.length === data.length && data.length > 0) {
                        setSelectedIds([]);
                      } else {
                        setSelectedIds(data.map(item => item.id));
                      }
                    }}>
                      <input 
                        type="checkbox" 
                        checked={data.length > 0 && selectedIds.length === data.length}
                        readOnly
                        className="w-5 h-5 rounded border-slate-300 text-emerald-500 focus:ring-emerald-500 pointer-events-none"
                      />
                      <span className="text-sm font-black text-slate-600 select-none">TÜMÜNÜ SEÇ</span>
                    </div>
                    {selectedIds.length > 0 && (
                      <button onClick={handleBulkDelete} disabled={isSubmitting} className="bg-red-500 text-white px-6 py-3.5 rounded-2xl font-black text-sm flex items-center gap-2 hover:bg-red-600 transition shadow-lg shadow-red-500/30">
                        <Trash2 size={20} /> ({selectedIds.length}) SİL
                      </button>
                    )}
                    <button onClick={() => { setIsSelectionMode(false); setSelectedIds([]); }} className="bg-slate-100 text-slate-600 px-6 py-3.5 rounded-2xl font-black text-sm hover:bg-slate-200 transition">
                      İPTAL
                    </button>
                  </>
                ) : (
                  <>
                    {data.length > 0 && (
                      <button onClick={() => setIsSelectionMode(true)} className="bg-blue-50 text-blue-600 px-6 py-3.5 rounded-2xl font-black text-sm flex items-center gap-2 hover:bg-blue-100 transition shadow-sm border border-blue-100">
                        Çoklu Seçim
                      </button>
                    )}
                    <button onClick={() => setIsAdding(true)} className="bg-emerald-500 text-white px-8 py-3.5 rounded-2xl font-black text-sm flex items-center gap-2 hover:bg-emerald-600 transition shadow-lg shadow-emerald-500/30">
                      <Plus size={20} /> {t.addSequence || 'Yeni Ekle'}
                    </button>
                  </>
                )}
              </>
            )}
            <button 
              onClick={(e) => { e.stopPropagation(); onClose(); }} 
              className="p-4 hover:bg-slate-100 rounded-3xl transition-colors text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={28} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-8 relative custom-scrollbar">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-6 text-slate-400">
              <div className="relative">
                <Loader2 className="animate-spin" size={64} />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-ping" />
                </div>
              </div>
              <p className="font-black uppercase tracking-[0.3em] text-[10px] animate-pulse text-slate-500">Senkronize Ediliyor...</p>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-10">
              <div className="bg-red-50 text-red-500 p-8 rounded-[32px] border border-red-100 max-w-md shadow-sm">
                <p className="font-black text-lg mb-2">Eyvah!</p>
                <p className="font-bold text-sm opacity-80">{error}</p>
                <button onClick={fetchData} className="mt-6 bg-red-500 text-white px-6 py-2 rounded-xl font-black text-xs hover:bg-red-600 transition">TEKRAR DENE</button>
              </div>
            </div>
          ) : (
            <div className={`grid gap-4 ${endpoint === '/api/sequences' ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'}`}>
              {data.map((item, idx) => renderCard(item, idx))}
            </div>
          )}
        </div>

        {/* OVERLAYS */}
        {isAdding && endpoint === '/api/sequences' && (
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xl z-[110] flex items-center justify-center p-10" onClick={() => setIsAdding(false)}>
            <div className="w-full max-w-5xl bg-white rounded-[40px] shadow-2xl flex flex-col overflow-hidden border border-white max-h-full" onClick={(e) => e.stopPropagation()}>
              <div className="p-8 border-b flex justify-between items-center bg-slate-50">
                <h3 className="text-2xl font-black text-slate-800">Hazır Şablonlar</h3>
                <button onClick={() => setIsAdding(false)} className="p-3 hover:bg-slate-200 rounded-2xl transition-colors"><X size={24} /></button>
              </div>
              <div className="flex-1 overflow-y-auto p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {PRESETS.map((p, i) => (
                  <button key={i} onClick={() => handleCreateSequence(p)} disabled={isSubmitting} className="group bg-slate-50 hover:bg-white p-6 rounded-[32px] border-2 border-transparent hover:border-emerald-500 transition-all flex flex-col items-center text-center gap-4">
                    <div className="w-16 h-16 rounded-3xl bg-white shadow-md flex items-center justify-center text-3xl">{p.emoji}</div>
                    <div><h4 className="font-black text-slate-800 mb-1">{p.name}</h4><p className="text-[10px] font-bold text-slate-400">{p.desc}</p></div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {editingItem && (
          <div className="absolute inset-0 bg-slate-100 z-[120] flex flex-col animate-in slide-in-from-bottom duration-500">
            <div className="flex-1 overflow-hidden p-8">
              <SequenceEditor sequence={editingItem} onSave={handleUpdateSequence} onCancel={() => setEditingItem(null)} onRun={handleRunSequence} isSaving={isSubmitting} token={token} />
            </div>
            <button onClick={() => setEditingItem(null)} className="absolute top-8 right-8 p-3 hover:bg-white rounded-2xl shadow-sm z-[130] transition-transform hover:scale-110"><X size={24} /></button>
          </div>
        )}

        {selectedImage && endpoint === '/api/images' && (
          <div className="absolute inset-0 z-[200] flex items-center justify-center p-4 sm:p-10 animate-in zoom-in-95 duration-300" onClick={() => setSelectedImage(null)}>
            <div className="absolute inset-0 bg-slate-900/90 backdrop-blur-md" />
            <div className="relative max-w-5xl w-full h-full flex flex-col items-center justify-center" onClick={(e) => e.stopPropagation()}>
              <img src={selectedImage.url} alt={selectedImage.name} className="max-h-[75vh] w-auto object-contain rounded-[40px] shadow-2xl border-4 border-white/10" />
              <div className="mt-8 bg-black/50 backdrop-blur-xl px-10 py-5 rounded-[32px] border border-white/10 flex flex-col items-center gap-3 shadow-xl">
                <h3 className="text-2xl font-black text-white uppercase tracking-wider">{selectedImage.name}</h3>
                {selectedImage.analysis_result && (
                  <div className="flex items-center gap-6 mt-1">
                    <span className={`px-5 py-1.5 rounded-xl text-sm font-black uppercase tracking-widest ${selectedImage.analysis_result.includes('Healthy') ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                      {selectedImage.analysis_result.replace(/_/g, ' ')}
                    </span>
                    <span className="text-white/60 font-black text-sm uppercase tracking-widest">GÜVEN: %{selectedImage.confidence_score}</span>
                  </div>
                )}
              </div>
              <button onClick={() => setSelectedImage(null)} className="absolute top-4 right-4 sm:top-10 sm:right-10 p-4 text-white/50 hover:text-white bg-black/40 hover:bg-black/60 rounded-3xl transition-all backdrop-blur-md shadow-lg"><X size={32} /></button>
            </div>
          </div>
        )}

        {expandedId && (() => {
          const item = data.find(d => d.id === expandedId);
          if (!item) return null;
          return (
            <div className="absolute inset-0 z-[150] flex items-center justify-center p-6 animate-in zoom-in-95 duration-200" onClick={() => setExpandedId(null)}>
              <div className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm" />
              <div className="relative w-full max-w-2xl bg-white rounded-[40px] shadow-2xl border border-white overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="p-8 border-b flex items-center gap-6 bg-slate-50/50">
                  <div className={`w-3 h-14 rounded-full bg-${item.color || 'gray'}-400 shadow-sm`} />
                  <div className="flex-1"><h3 className="text-2xl font-black text-slate-800 uppercase tracking-tight">{item.name}</h3><p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">{item.body?.length || 0} ADIM</p></div>
                  <button onClick={() => setExpandedId(null)} className="p-4 hover:bg-white rounded-3xl transition-all shadow-sm"><X size={24} /></button>
                </div>
                <div className="p-8 grid grid-cols-2 gap-4">
                  {Object.entries(item).map(([k, v]) => {
                    if (['id','name','body','color','args','created_at','updated_at','meta'].includes(k)) return null;
                    if (typeof v === 'object' || v === null || v === '') return null;
                    return (
                      <div key={k} className="flex flex-col bg-slate-50 px-4 py-3 rounded-2xl border border-slate-100">
                        <span className="font-black text-[9px] uppercase tracking-tighter text-slate-400 mb-1">{k.replace(/_/g, ' ')}</span>
                        <span className="font-black text-slate-700 text-sm truncate">{String(v)}</span>
                      </div>
                    );
                  })}
                  <div className="col-span-2 grid grid-cols-2 gap-4 mt-4 pt-6 border-t">
                    <div className="bg-emerald-50/50 p-4 rounded-2xl border border-emerald-100"><p className="text-[9px] font-black text-emerald-600 uppercase mb-1">Oluşturulma</p><p className="text-xs font-black text-slate-700">{new Date(item.created_at).toLocaleString()}</p></div>
                    <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-100"><p className="text-[9px] font-black text-blue-600 uppercase mb-1">Güncelleme</p><p className="text-xs font-black text-slate-700">{new Date(item.updated_at).toLocaleString()}</p></div>
                  </div>
                </div>
                <div className="p-8 bg-slate-50 border-t flex gap-4">
                  <button onClick={() => { setExpandedId(null); handleRunSequence(item); }} className="flex-1 bg-emerald-500 text-white py-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:bg-emerald-600 shadow-lg shadow-emerald-500/20"><Play size={18} fill="currentColor" /> ÇALIŞTIR</button>
                  <button onClick={() => { setExpandedId(null); setEditingItem(item); }} className="flex-1 bg-white text-blue-600 border-2 border-blue-100 py-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:bg-blue-50 transition-all"><Settings2 size={18} /> DÜZENLE</button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
    ) : null
  );
}
