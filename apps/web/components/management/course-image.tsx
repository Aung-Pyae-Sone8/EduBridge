'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { Field, inputClass } from './common';

const formats = ['image/jpeg', 'image/png', 'image/webp'];

async function previewImage(file: File) {
  if (!formats.includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)
    throw new Error('Choose a JPEG, PNG, or WebP file up to 5 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 960 / bitmap.width, 540 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.55]) {
      const url = canvas.toDataURL('image/webp', quality);
      if (url.startsWith('data:image/') && url.length <= 320000) return url;
    }
    throw new Error('Choose a smaller image.');
  } finally {
    bitmap.close();
  }
}

export function CourseImage({ current }: { current?: string | null }) {
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [removed, setRemoved] = useState(false);
  async function select(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setPreview('');
    setRemoved(false);
    setError('');
    input.setCustomValidity('');
    if (!file) {
      setPending(false);
      return;
    }
    setPending(true);
    input.setCustomValidity('Please wait for the image preview.');
    try {
      const url = await previewImage(file);
      if (input.files?.[0] !== file) return;
      setPreview(url);
      input.setCustomValidity('');
    } catch (cause) {
      if (input.files?.[0] !== file) return;
      const message =
        cause instanceof Error &&
        !(cause instanceof DOMException) &&
        cause.message
          ? cause.message
          : 'Could not read this image. Choose a different file.';
      input.setCustomValidity(message);
      setError(message);
    } finally {
      if (input.files?.[0] === file) setPending(false);
    }
  }
  const source = preview || (!removed && current);
  return (
    <div className="space-y-2">
      <Field label="Course image">
        <input
          type="file"
          ref={picker}
          accept={formats.join(',')}
          className={inputClass}
          onChange={select}
          aria-describedby="course-image-help"
          aria-busy={pending}
          onClick={(event) => {
            if (pending) event.preventDefault();
          }}
        />
      </Field>
      <p id="course-image-help" className="text-sm text-muted-foreground">
        JPEG, PNG, or WebP, up to 5 MB. A landscape image works best.
      </p>
      {pending && <p role="status">Preparing image…</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {source && (
        <img
          src={source}
          alt="Course image preview"
          className="max-h-40 max-w-full rounded-lg object-contain"
          referrerPolicy="no-referrer"
        />
      )}
      {preview && (
        <input
          type="hidden"
          name="thumbnailImage"
          value={preview.split(',')[1]}
        />
      )}
      {(preview || error) && (
        <button
          type="button"
          className="text-sm font-semibold text-primary hover:underline"
          onClick={() => {
            if (picker.current) {
              picker.current.value = '';
              picker.current.setCustomValidity('');
            }
            setError('');
            setPreview('');
          }}
        >
          Clear selection
        </button>
      )}
      {current && !preview && !pending && !error && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="removeImage"
            checked={removed}
            onChange={(event) => setRemoved(event.target.checked)}
          />
          Remove current image
        </label>
      )}
    </div>
  );
}
