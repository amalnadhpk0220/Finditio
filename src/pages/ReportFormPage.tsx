import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Lock, Sparkles, Upload } from 'lucide-react';
import { CursorCard, CursorCardsContainer } from '@/components/ui/cursor-cards';
import { MagneticButton } from '@/components/ui/motion-footer';
import { ItemImage } from '../components/ItemImage';
import type { Screen } from '../components/TopNav';
import { api } from '../services/api';
import type { AiAttributes, Profile, ReportType } from '../types';

interface ReportFormPageProps {
  type: ReportType;
  user: Profile | null;
  onNavigate: (screen: Screen) => void;
  onReportCreated: () => Promise<void>;
}

export function ReportFormPage({ type, user, onNavigate, onReportCreated }: ReportFormPageProps) {
  const isFound = type === 'found';
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [eventTime, setEventTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [description, setDescription] = useState('');
  const [secretDetails, setSecretDetails] = useState('');

  const [imagePreview, setImagePreview] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [imageMime, setImageMime] = useState('image/jpeg');

  const [aiAttributes, setAiAttributes] = useState<AiAttributes | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setImageMime(file.type || 'image/jpeg');

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      setImagePreview(result);
      const commaIdx = result.indexOf(',');
      setImageBase64(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      setAiAttributes(null);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!imageBase64) {
      setError('Upload a photograph before running AI analysis.');
      return;
    }
    setError(null);
    setAnalyzing(true);
    try {
      const res = await api.analyzeImage({ imageBase64, mimeType: imageMime });
      setAiAttributes(res.attributes);
      if (!category.trim() && res.attributes.category !== 'unknown') {
        setCategory(res.attributes.category);
      }
      if (!itemName.trim() && res.attributes.category !== 'unknown') {
        const primaryColor = res.attributes.colors[0] ? `${res.attributes.colors[0]} ` : '';
        const formatted = `${primaryColor}${res.attributes.category}`.replace(/\b\w/g, (c) => c.toUpperCase());
        setItemName(formatted);
      }
      if (!description.trim() && res.attributes.summary) {
        setDescription(res.attributes.summary);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI image analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNavigate('auth');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api.createReport({
        type,
        item_name: itemName,
        category: category || aiAttributes?.category || 'item',
        description,
        image_path: imagePreview,
        location,
        event_time: eventTime,
        ai_attributes: aiAttributes,
        secret_details: isFound ? secretDetails : undefined,
      });
      await onReportCreated();
      onNavigate('matches');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CursorCardsContainer proximityRange={420} className="space-y-6">
      <CursorCard
        className="p-6 sm:p-8"
        illuminationRadius={280}
        primaryHue="#22D3EE"
        secondaryHue="#0284C7"
        borderColor="rgba(51, 65, 85, 0.7)"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] uppercase text-cyan-400">
              {isFound ? 'Found Item Intake' : 'Lost Item Intake'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-extrabold footer-text-glow mt-1">
              {isFound ? 'Report a Found Item' : 'Report a Lost Item'}
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              {isFound
                ? 'Upload a photo and record private details only the true owner would know.'
                : 'Upload a photo or describe your lost item so Matching Detective can scan campus reports.'}
            </p>
          </div>
          {!user && (
            <MagneticButton
              type="button"
              onClick={() => onNavigate('auth')}
              className="inline-flex items-center px-5 py-2.5 text-xs font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-full whitespace-nowrap shrink-0 transition-colors"
            >
              Sign In to Submit
            </MagneticButton>
          )}
        </div>
      </CursorCard>

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-red-950/70 border border-red-700/60 text-sm text-red-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Photo & Gemini Vision Analysis */}
        <CursorCard
          className="lg:col-span-5 p-5 sm:p-6"
          illuminationRadius={240}
          primaryHue="#22D3EE"
          secondaryHue="#0284C7"
          borderColor="rgba(51, 65, 85, 0.7)"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="rep-photo-input" className="block text-xs font-semibold tracking-wide uppercase text-slate-300 mb-2">
                Item Photograph
              </label>
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-700/80 bg-slate-950/70">
                {imagePreview ? (
                  <ItemImage
                    src={imagePreview}
                    alt="Uploaded item preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <label
                    htmlFor="rep-photo-drop"
                    className="w-full h-full flex flex-col items-center justify-center p-6 text-center cursor-pointer hover:bg-slate-900/70 transition-colors"
                  >
                    <Upload className="w-7 h-7 text-cyan-400 mb-2" strokeWidth={1.5} aria-hidden="true" />
                    <span className="text-sm font-semibold text-white">Upload Item Photo</span>
                    <span className="text-xs text-slate-300 mt-1">PNG or JPG up to 5 MB</span>
                    <input id="rep-photo-drop" type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label
                  htmlFor="rep-photo-input"
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 rounded-full cursor-pointer transition-colors"
                >
                  Choose File
                  <input id="rep-photo-input" type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                </label>
                {imagePreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreview('');
                      setImageBase64('');
                      setAiAttributes(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer transition-colors"
                  >
                    Clear Photo
                  </button>
                )}
              </div>
            </div>

            <MagneticButton
              type="button"
              disabled={analyzing || !imageBase64}
              onClick={handleAnalyze}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-xs font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-45 disabled:pointer-events-none rounded-full transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {analyzing ? 'Analysing with Gemini Vision...' : 'Analyse Photo with Image Detective'}
            </MagneticButton>

            {aiAttributes && (
              <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800/90 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Image Detective Output</span>
                  {aiAttributes.confidence !== null && (
                    <span className="font-mono tabular-nums text-cyan-300">
                      {Math.round(aiAttributes.confidence * 100)}% confidence
                    </span>
                  )}
                </div>
                <p className="text-slate-300 leading-relaxed">{aiAttributes.summary}</p>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-slate-300">
                  <div>
                    <span className="text-slate-300">Category:</span>{' '}
                    <span className="font-medium text-slate-100">{aiAttributes.category}</span>
                  </div>
                  <div>
                    <span className="text-slate-300">Colours:</span>{' '}
                    <span className="font-medium text-slate-100">{aiAttributes.colors.join(', ') || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-300">Material:</span>{' '}
                    <span className="font-medium text-slate-100">{aiAttributes.material || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-300">Condition:</span>{' '}
                    <span className="font-medium text-slate-100">{aiAttributes.condition || '—'}</span>
                  </div>
                </div>
                {aiAttributes.features.length > 0 && (
                  <div className="pt-1 text-slate-300">
                    <span className="text-slate-300">Features:</span>{' '}
                    <span className="text-slate-200">{aiAttributes.features.join(' · ')}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </CursorCard>

        {/* Right: Report Metadata & Confidential Verification Details */}
        <CursorCard
          className="lg:col-span-7 p-5 sm:p-6"
          illuminationRadius={260}
          primaryHue="#22D3EE"
          secondaryHue="#0284C7"
          borderColor="rgba(51, 65, 85, 0.7)"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="rep-name" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Item Name
                </label>
                <input
                  id="rep-name"
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder={isFound ? 'e.g. Dark Blue Backpack' : 'e.g. Navy Canvas Backpack'}
                  className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 bg-slate-950/70 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label htmlFor="rep-cat" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Category
                </label>
                <input
                  id="rep-cat"
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="backpack, phone, water bottle..."
                  className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 bg-slate-950/70 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="rep-loc" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {isFound ? 'Where Item Was Found' : 'Last Seen Location'}
                </label>
                <input
                  id="rep-loc"
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Science Hall Room 204"
                  className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 bg-slate-950/70 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label htmlFor="rep-time" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {isFound ? 'Time Found' : 'Approximate Time Lost'}
                </label>
                <input
                  id="rep-time"
                  type="datetime-local"
                  required
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm text-white bg-slate-950/70 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400 font-mono [color-scheme:dark]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="rep-desc" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Public Description
              </label>
              <textarea
                id="rep-desc"
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Visible features, straps, stickers, or exterior condition (visible to campus users)."
                className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 bg-slate-950/70 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
              />
            </div>

            {isFound && (
              <div className="p-4 rounded-xl bg-slate-950/65 border border-cyan-500/30">
                <label htmlFor="rep-secret" className="flex items-center gap-2 text-xs font-semibold text-cyan-300 mb-1.5">
                  <Lock className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  Confidential Verification Details (Server-Side Only)
                </label>
                <p className="text-xs text-slate-300 mb-2.5">
                  Record contents inside the bag, serial numbers, or hidden marks. Never shown publicly—used only by
                  Verification Detective to prepare ownership questions for claimants.
                </p>
                <textarea
                  id="rep-secret"
                  rows={3}
                  value={secretDetails}
                  onChange={(e) => setSecretDetails(e.target.value)}
                  placeholder="e.g. Spiral notebook with initials M.C., brass locker key on green ring, TI-84 calculator inside front pocket."
                  className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 bg-slate-950/80 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                />
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => onNavigate(user ? 'dashboard' : 'landing')}
                className="px-4 py-2.5 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <MagneticButton
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-full transition-colors"
              >
                {submitting
                  ? 'Submitting & Scanning Matches...'
                  : isFound
                    ? 'Submit Found Report'
                    : 'Submit Lost Report'}
              </MagneticButton>
            </div>
          </div>
        </CursorCard>
      </form>
    </CursorCardsContainer>
  );
}
