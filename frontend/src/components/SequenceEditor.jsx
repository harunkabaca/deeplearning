import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Move, Zap, Clock, MessageSquare, Trash2, ArrowUp, ArrowDown,
  Plus, Save, ChevronDown, ChevronUp, Settings2, Target, Play,
  Home, AlertTriangle, Eye, RefreshCw, Loader2
} from 'lucide-react';
import { CLOUD_URL, API_BASE } from '../config';

// ─── Adım Türleri ──────────────────────────────────────────────────────────────
const STEP_TYPES = [
  { kind: 'move_absolute',  label: 'Harekete Geç',     icon: Move,         color: 'text-blue-500',   bg: 'bg-blue-500/10',   border: 'border-blue-500/30'   },
  { kind: 'write_pin',      label: 'Pin Yaz',           icon: Zap,          color: 'text-amber-500',  bg: 'bg-amber-500/10',  border: 'border-amber-500/30'  },
  { kind: 'read_pin',       label: 'Pin Oku',           icon: Eye,          color: 'text-cyan-500',   bg: 'bg-cyan-500/10',   border: 'border-cyan-500/30'   },
  { kind: 'wait',           label: 'Bekle',             icon: Clock,        color: 'text-purple-500', bg: 'bg-purple-500/10', border: 'border-purple-500/30' },
  { kind: 'send_message',   label: 'Mesaj Gönder',      icon: MessageSquare,color: 'text-indigo-500', bg: 'bg-indigo-500/10', border: 'border-indigo-500/30' },
  { kind: 'execute',        label: 'Sekans Çalıştır',   icon: Play,         color: 'text-emerald-500',bg: 'bg-emerald-500/10',border: 'border-emerald-500/30'},
  { kind: 'find_home',      label: 'Kalibre Et',        icon: Home,         color: 'text-orange-500', bg: 'bg-orange-500/10', border: 'border-orange-500/30' },
  { kind: 'emergency_lock', label: 'Acil Durdur',       icon: AlertTriangle,color: 'text-red-500',    bg: 'bg-red-500/10',    border: 'border-red-500/30'    },
];

const getTypeInfo = (kind) => STEP_TYPES.find(t => t.kind === kind) || STEP_TYPES[0];

const defaultArgs = (kind) => {
  switch (kind) {
    case 'move_absolute':  return { location: { kind: 'coordinate', args: { x: 0, y: 0, z: 0 } }, offset: { kind: 'coordinate', args: { x: 0, y: 0, z: 0 } }, speed: 100 };
    case 'write_pin':      return { pin_number: 9, pin_value: 1, pin_mode: 0 };
    case 'read_pin':       return { pin_number: 9, pin_mode: 0, label: 'pin9' };
    case 'wait':           return { milliseconds: 1000 };
    case 'send_message':   return { message: 'İşlem tamamlandı', message_type: 'info' };
    case 'execute':        return { sequence_id: '' };
    case 'find_home':      return { axis: 'all', speed: 50 };
    case 'emergency_lock': return {};
    default:               return {};
  }
};

const stepSummary = (step) => {
  const a = step.args || {};
  switch (step.kind) {
    case 'move_absolute':  return `X:${a.location?.args?.x ?? 0}  Y:${a.location?.args?.y ?? 0}  Z:${a.location?.args?.z ?? 0}  Hız:${a.speed ?? 100}%`;
    case 'write_pin':      return `Pin ${a.pin_number} → ${a.pin_value ? 'AÇIK' : 'KAPALI'}`;
    case 'read_pin':       return `Pin ${a.pin_number} oku`;
    case 'wait':           return `${(a.milliseconds / 1000).toFixed(1)} sn bekle`;
    case 'send_message':   return a.message || '—';
    case 'execute':        return a.sequence_id ? `Sekans #${a.sequence_id}` : 'Sekans seçilmedi';
    case 'find_home':      return `Eksen: ${a.axis ?? 'all'}`;
    case 'emergency_lock': return 'Robotu kilitle';
    default:               return step.kind;
  }
};

// ─── Adım Detay Editörü ────────────────────────────────────────────────────────
function StepEditor({ step, index, onChange, sequences }) {
  const a = step.args || {};
  const set = (patch) => onChange(index, { ...a, ...patch });

  const inputCls = 'bg-white border border-slate-200 rounded-2xl px-4 py-3 text-sm font-mono outline-none w-full focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition';
  const labelCls = 'text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1';

  return (
    <div className="grid grid-cols-2 gap-5 mt-5 pt-5 border-t border-slate-100">
      {step.kind === 'move_absolute' && (
        <>
          {['x','y','z'].map(axis => (
            <div key={axis} className="flex flex-col gap-1">
              <label className={labelCls}><Target size={10} className="inline mr-1"/>{axis.toUpperCase()} (mm)</label>
              <input type="number" className={inputCls}
                value={a.location?.args?.[axis] ?? 0}
                onChange={e => {
                  const loc = { ...a.location, args: { ...a.location?.args, [axis]: Number(e.target.value) } };
                  set({ location: loc });
                }}
              />
            </div>
          ))}
          <div className="flex flex-col gap-1">
            <label className={labelCls}>Hız (%)</label>
            <input type="number" min={1} max={100} className={inputCls}
              value={a.speed ?? 100}
              onChange={e => set({ speed: Number(e.target.value) })}
            />
          </div>
        </>
      )}

      {(step.kind === 'write_pin' || step.kind === 'read_pin') && (
        <>
          <div className="flex flex-col gap-1">
            <label className={labelCls}>Pin Numarası</label>
            <select className={inputCls} value={a.pin_number ?? 9} onChange={e => set({ pin_number: Number(e.target.value) })}>
              <option value={8}>Pin 8 — Işık</option>
              <option value={9}>Pin 9 — Su</option>
              <option value={10}>Pin 10 — Vakum</option>
              {[1,2,3,4,5,6,7,11,12,13].map(p => <option key={p} value={p}>Pin {p}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className={labelCls}>Mod</label>
            <select className={inputCls} value={a.pin_mode ?? 0} onChange={e => set({ pin_mode: Number(e.target.value) })}>
              <option value={0}>Dijital</option>
              <option value={1}>Analog</option>
            </select>
          </div>
          {step.kind === 'write_pin' && (
            <div className="flex flex-col gap-1 col-span-2">
              <label className={labelCls}>Durum</label>
              <div className="flex gap-3">
                {[1, 0].map(val => (
                  <button key={val} onClick={() => set({ pin_value: val })}
                    className={`flex-1 py-3 rounded-2xl text-xs font-black uppercase transition-all ${a.pin_value === val ? (val ? 'bg-amber-500 text-white shadow-lg shadow-amber-200' : 'bg-slate-700 text-white') : 'bg-slate-100 text-slate-400'}`}>
                    {val ? 'AÇIK' : 'KAPALI'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {step.kind === 'wait' && (
        <div className="col-span-2 flex flex-col gap-1">
          <label className={labelCls}>Bekleme Süresi (ms)</label>
          <input type="number" min={0} className={inputCls} value={a.milliseconds ?? 1000}
            onChange={e => set({ milliseconds: Number(e.target.value) })} />
          <p className="text-[10px] text-slate-400 mt-1">= {((a.milliseconds || 0) / 1000).toFixed(2)} saniye</p>
        </div>
      )}

      {step.kind === 'send_message' && (
        <>
          <div className="col-span-2 flex flex-col gap-1">
            <label className={labelCls}>Mesaj</label>
            <input type="text" className={inputCls} value={a.message ?? ''}
              onChange={e => set({ message: e.target.value })} placeholder="Mesajınızı yazın..." />
          </div>
          <div className="flex flex-col gap-1">
            <label className={labelCls}>Mesaj Türü</label>
            <select className={inputCls} value={a.message_type ?? 'info'} onChange={e => set({ message_type: e.target.value })}>
              <option value="info">Bilgi</option>
              <option value="warn">Uyarı</option>
              <option value="error">Hata</option>
              <option value="success">Başarı</option>
              <option value="busy">Meşgul</option>
              <option value="fun">Eğlenceli</option>
            </select>
          </div>
        </>
      )}

      {step.kind === 'execute' && (
        <div className="col-span-2 flex flex-col gap-1">
          <label className={labelCls}>Çalıştırılacak Sekans</label>
          {sequences.length === 0
            ? <p className="text-xs text-slate-400 italic">Yükleniyor...</p>
            : <select className={inputCls} value={a.sequence_id ?? ''} onChange={e => set({ sequence_id: Number(e.target.value) })}>
                <option value="">— Seçin —</option>
                {sequences.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
          }
        </div>
      )}

      {step.kind === 'find_home' && (
        <>
          <div className="flex flex-col gap-1">
            <label className={labelCls}>Eksen</label>
            <select className={inputCls} value={a.axis ?? 'all'} onChange={e => set({ axis: e.target.value })}>
              <option value="all">Tümü (X+Y+Z)</option>
              <option value="x">X Ekseni</option>
              <option value="y">Y Ekseni</option>
              <option value="z">Z Ekseni</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className={labelCls}>Hız (%)</label>
            <input type="number" min={1} max={100} className={inputCls}
              value={a.speed ?? 50} onChange={e => set({ speed: Number(e.target.value) })} />
          </div>
        </>
      )}

      {step.kind === 'emergency_lock' && (
        <div className="col-span-2 p-4 bg-red-50 border border-red-200 rounded-2xl">
          <p className="text-xs font-black text-red-600 uppercase tracking-wide">⚠️ Bu adım robotu anında kilitler. Yeniden başlatmak için UNLOCK gerekir.</p>
        </div>
      )}
    </div>
  );
}

// ─── Ana Bileşen ───────────────────────────────────────────────────────────────
export default function SequenceEditor({ sequence, onSave, onCancel, onRun, isSaving, token }) {
  const [steps,     setSteps]     = useState([]);
  const [name,      setName]      = useState('');
  const [color,     setColor]     = useState('gray');
  const [openIdx,   setOpenIdx]   = useState(null);
  const [sequences, setSequences] = useState([]);
  const [seqLoading,setSeqLoading]= useState(false);
  const [dirty,     setDirty]     = useState(false);

  useEffect(() => {
    setSteps(sequence.body || []);
    setName(sequence.name || '');
    setColor(sequence.color || 'gray');
    setOpenIdx(null);
    setDirty(false);
  }, [sequence]);

  // Alt sekanslar için listeyi çek
  useEffect(() => {
    if (!token) return;
    setSeqLoading(true);
    axios.get(`${CLOUD_URL}/api/sequences`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => setSequences(r.data))
      .catch(() => {})
      .finally(() => setSeqLoading(false));
  }, [token]);

  const markDirty = () => setDirty(true);

  const addStep = (kind) => {
    setSteps(prev => {
      const next = [...prev, { kind, args: defaultArgs(kind), body: [] }];
      setOpenIdx(next.length - 1);
      markDirty();
      return next;
    });
  };

  const removeStep = (i) => {
    setSteps(prev => prev.filter((_, idx) => idx !== i));
    setOpenIdx(null);
    markDirty();
  };

  const moveStep = (i, dir) => {
    const j = dir === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    setSteps(next);
    setOpenIdx(j);
    markDirty();
  };

  const updateStepArgs = (i, newArgs) => {
    setSteps(prev => prev.map((s, idx) => idx === i ? { ...s, args: newArgs } : s));
    markDirty();
  };

  const COLORS = ['gray','red','orange','yellow','green','blue','purple','pink'];

  return (
    <div className="flex flex-col h-full">

      {/* ── Üst Bar ── */}
      <div className="flex items-center gap-4 bg-white p-5 rounded-3xl border border-slate-100 shadow-sm mb-6 flex-shrink-0">
        {/* Renk Seçici */}
        <div className="relative group">
          <div className={`w-10 h-10 rounded-2xl cursor-pointer border-2 border-white shadow-md bg-${color}-400`} />
          <div className="absolute top-12 left-0 hidden group-hover:flex flex-wrap gap-1.5 bg-white p-3 rounded-2xl shadow-2xl border z-50 w-52">
            {COLORS.map(c => (
              <button key={c} onClick={() => { setColor(c); markDirty(); }}
                className={`w-7 h-7 rounded-xl bg-${c}-400 border-2 transition-transform hover:scale-110 ${color === c ? 'border-slate-800 scale-110' : 'border-transparent'}`} />
            ))}
          </div>
        </div>

        <div className="flex-1">
          <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Komut Adı</label>
          <input value={name} onChange={e => { setName(e.target.value); markDirty(); }}
            className="w-full bg-transparent border-none outline-none font-black text-xl text-slate-800 placeholder:text-slate-200"
            placeholder="İsimsiz Komut..." />
        </div>

        <div className="flex items-center gap-3 flex-shrink-0">
          {dirty && <span className="text-[10px] font-black text-amber-500 uppercase animate-pulse">● Kaydedilmedi</span>}
          
          <button onClick={() => onRun(sequence)} disabled={dirty || isSaving}
            className="bg-emerald-50 text-emerald-600 px-5 py-2.5 rounded-2xl font-black text-xs flex items-center gap-2 hover:bg-emerald-100 active:scale-95 transition-all uppercase disabled:opacity-40">
            <Play size={16} fill="currentColor" />
            ÇALIŞTIR
          </button>

          <button onClick={() => onSave({ ...sequence, name, color, body: steps })} disabled={isSaving}
            className="bg-emerald-500 text-white px-7 py-2.5 rounded-2xl font-black text-xs flex items-center gap-2 hover:bg-emerald-600 active:scale-95 transition shadow-lg shadow-emerald-500/20 uppercase disabled:opacity-60">
            {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            KAYDET
          </button>
        </div>
      </div>

      <div className="flex gap-6 flex-1 overflow-hidden min-h-0">

        {/* ── Adım Listesi ── */}
        <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-2" style={{ scrollbarWidth: 'thin' }}>

          {steps.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center opacity-20 border-4 border-dashed border-slate-300 rounded-[40px] p-16 min-h-[200px]">
              <Plus size={56} className="mb-4" />
              <p className="font-black text-sm uppercase tracking-widest">Henüz adım yok</p>
              <p className="text-[11px] mt-2 opacity-70">Sağ panelden adım türü seçin</p>
            </div>
          )}

          {steps.map((step, idx) => {
            const ti = getTypeInfo(step.kind);
            const isOpen = openIdx === idx;
            return (
              <div key={idx} className={`bg-white rounded-[28px] border shadow-sm transition-all ${isOpen ? 'border-emerald-400 shadow-md' : 'border-slate-100 hover:border-slate-300'}`}>
                {/* Kart Başlığı */}
                <div onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="flex items-center gap-4 p-5 cursor-pointer select-none">
                  {/* Step Number */}
                  <div className={`w-7 h-7 rounded-full text-[11px] font-black flex items-center justify-center flex-shrink-0 ${isOpen ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    {idx + 1}
                  </div>
                  {/* Icon */}
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${ti.bg} ${ti.color}`}>
                    <ti.icon size={20} />
                  </div>
                  {/* Info */}
                  <div className="flex-1 overflow-hidden">
                    <h4 className={`text-xs font-black uppercase tracking-tight ${isOpen ? 'text-emerald-600' : 'text-slate-800'}`}>{ti.label}</h4>
                    <p className="text-[10px] text-slate-400 font-mono truncate">{stepSummary(step)}</p>
                  </div>
                  {/* Controls */}
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 flex-shrink-0" onClick={e => e.stopPropagation()}>
                    <button onClick={() => moveStep(idx, 'up')} disabled={idx === 0}
                      className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 disabled:opacity-20"><ArrowUp size={14} /></button>
                    <button onClick={() => moveStep(idx, 'down')} disabled={idx === steps.length - 1}
                      className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 disabled:opacity-20"><ArrowDown size={14} /></button>
                    <button onClick={() => removeStep(idx)}
                      className="p-2 rounded-xl hover:bg-red-50 text-red-400"><Trash2 size={14} /></button>
                  </div>
                  <div className="text-slate-300 flex-shrink-0">
                    {isOpen ? <ChevronUp size={18}/> : <ChevronDown size={18}/>}
                  </div>
                </div>
                {/* Detay Editörü */}
                {isOpen && (
                  <div className={`px-6 pb-6 rounded-b-[28px] ${ti.bg}`}>
                    <StepEditor step={step} index={idx} onChange={updateStepArgs} sequences={sequences} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* ── Sağ Panel: Adım Ekle ── */}
        <div className="w-64 flex-shrink-0 flex flex-col gap-3 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
          <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] px-1">Adım Ekle</h3>
          {STEP_TYPES.map(type => (
            <button key={type.kind} onClick={() => addStep(type.kind)}
              className={`flex items-center gap-4 p-4 rounded-[24px] bg-white border text-left transition-all hover:scale-[1.03] hover:shadow-lg active:scale-95 ${type.border}`}>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${type.bg} ${type.color}`}>
                <type.icon size={18} />
              </div>
              <div>
                <h5 className="text-[11px] font-black uppercase text-slate-800">{type.label}</h5>
              </div>
            </button>
          ))}

          {/* İstatistik */}
          {steps.length > 0 && (
            <div className="mt-3 p-4 bg-slate-900 text-white rounded-[24px] flex flex-col gap-2">
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Özet</p>
              <p className="font-mono text-lg font-black">{steps.length} <span className="text-[10px] text-slate-400 font-bold">Adım</span></p>
              <div className="grid grid-cols-2 gap-1">
                {STEP_TYPES.filter(t => steps.some(s => s.kind === t.kind)).map(t => (
                  <div key={t.kind} className={`text-[9px] font-black px-2 py-1 rounded-lg ${t.bg} ${t.color}`}>
                    {steps.filter(s => s.kind === t.kind).length}× {t.label}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
