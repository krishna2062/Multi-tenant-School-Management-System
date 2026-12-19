import React, { useRef, useState } from 'react';
import { ImagePlus, Trash2, Upload } from 'lucide-react';

interface ImageUploadFieldProps {
  label: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  required?: boolean;
  shape?: 'circle' | 'square';
  fit?: 'cover' | 'contain';
  helperText?: string;
  maxDimension?: number;
}

function resizeImageFile(file: File, maxDimension: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas is unavailable.'));
          return;
        }
        const isPng = file.type === 'image/png' || file.type === 'image/webp';
        if (!isPng) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = isPng ? 'image/png' : 'image/jpeg';
        let compressed = canvas.toDataURL(outputMime, 0.84);
        if (compressed.length > 680_000) {
          compressed = canvas.toDataURL('image/jpeg', 0.72);
        }
        if (compressed.length > 740_000) {
          reject(new Error('Image is still too large after compression. Choose a smaller image.'));
          return;
        }
        resolve(compressed);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  label,
  value,
  onChange,
  required = false,
  shape = 'circle',
  fit = 'cover',
  helperText = 'PNG, JPG, or WEBP (auto-resized for fast saving)',
  maxDimension = 300,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('Please select a PNG, JPG, WEBP, or GIF image.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setError('Image must be smaller than 6 MB.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const resized = await resizeImageFile(file, maxDimension);
      onChange(resized);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    } finally {
      setLoading(false);
    }
  };

  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-xl';

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-slate-700">
        {label} {required && <span className="text-rose-600">*</span>}
      </label>
      <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div
          className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden border border-slate-200 bg-white ${shapeClass}`}
        >
          {value ? (
            <img
              src={value}
              alt={label}
              className={`h-full w-full ${fit === 'contain' ? 'object-contain p-1' : 'object-cover'}`}
            />
          ) : (
            <ImagePlus className="h-6 w-6 text-slate-400" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {loading ? 'Processing...' : value ? 'Change Photo' : 'Upload Image'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500">{helperText}</p>
          {error && <p className="text-[11px] font-medium text-rose-600">{error}</p>}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>
    </div>
  );
};
