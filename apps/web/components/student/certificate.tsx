'use client';

import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { certificatePdf, drawCertificate, issueDate } from '@/lib/certificate';
import type { Certificate } from '@/lib/student';

export function CertificateCard({ certificate }: { certificate: Certificate }) {
  const preview = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const canvas = preview.current;
    if (!canvas) return;
    let active = true;
    void document.fonts.ready.then(() => {
      if (active) drawCertificate(canvas, certificate);
    });
    return () => {
      active = false;
    };
  }, [certificate]);

  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const url = URL.createObjectURL(await certificatePdf(certificate));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'EduBridge-' + certificate.reference + '.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="bg-emerald-950/5 p-3 sm:p-6">
        <canvas
          ref={preview}
          width={1200}
          height={848}
          className="mx-auto block h-auto w-full max-w-3xl shadow-md"
          role="img"
          aria-label={`EduBridge Myanmar certificate of completion for ${certificate.issuedName} in ${certificate.issuedCourseTitle}`}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-bold wrap-anywhere">
            {certificate.issuedCourseTitle}
          </h2>
          <p className="mt-1 text-sm wrap-anywhere text-muted-foreground">
            {certificate.issuedName} · {issueDate(certificate.issuedAt)}
          </p>
          <p className="mt-1 text-xs break-all text-muted-foreground">
            ID {certificate.reference}
          </p>
        </div>
        <Button onClick={download} disabled={busy}>
          <Download aria-hidden="true" />
          {busy ? 'Preparing PDF…' : 'Download PDF'}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="px-5 pb-4 text-sm text-destructive">
          Couldn’t create the PDF. Please try again.
        </p>
      )}
    </article>
  );
}
