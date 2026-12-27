import type { Certificate } from './student';

const width = 1200;
const height = 848;
const green = '#075644';
const ink = '#103c36';
const gold = '#ba8a3b';
const sans = '"DM Sans Variable", Arial, sans-serif';
const serif = 'Georgia, "Times New Roman", serif';

export function issueDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'Asia/Yangon',
  }).format(new Date(value));
}

// Keep combining marks together when a long name or course has no spaces.
export function wrapText(text: string, fits: (line: string) => boolean) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const { segment } of new Intl.Segmenter().segment(word)) {
      if (line && !fits(line + segment)) {
        lines.push(line);
        line = '';
      }
      line += segment;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawCertificate(
  canvas: HTMLCanvasElement,
  data: Certificate,
  scale = 1,
) {
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fffdf6';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const shape = (color: string, path: string) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  const label = (
    text: string,
    x: number,
    y: number,
    font: string,
    color = ink,
    spacing = 0,
  ) => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.letterSpacing = spacing + 'px';
    ctx.fillText(text, x, y);
    ctx.letterSpacing = '0px';
  };
  const fitted = (
    text: string,
    y: number,
    size: number,
    family: string,
    room: number,
    color: string,
  ) => {
    for (; size >= 10; size -= 2) {
      const font = '600 ' + size + 'px ' + family;
      ctx.font = font;
      const lines = wrapText(
        text,
        (line) => ctx.measureText(line).width <= 936,
      );
      const step = size * 1.45;
      if (lines.length * step <= room) {
        lines.forEach((line, i) =>
          label(
            line,
            600,
            y + (i - (lines.length - 1) / 2) * step,
            font,
            color,
          ),
        );
        return;
      }
    }
  };

  // Mirrored silk bands and engraved border.
  for (let side = 0; side < 2; side++) {
    ctx.save();
    if (side) {
      ctx.translate(width, height);
      ctx.rotate(Math.PI);
    }
    shape(green, 'M0 0 H322 Q112 50 0 260 Z');
    shape('#08765a', 'M0 0 H186 Q46 65 0 188 Z');
    shape('#dfb767', 'M0 218 Q106 39 283 0 H304 Q109 47 0 226 Z');
    ctx.strokeStyle = '#cdab68';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(32, 32, width - 64, height - 64);
    ctx.strokeRect(40, 40, width - 80, height - 80);
    shape(
      gold,
      'M1136 59 l6 -6 6 6 -6 6 Z M1128 58 h-83 v2 h83 Z M1141 73 v83 h2 V73 Z',
    );
    ctx.restore();
  }

  shape(
    green,
    'M475 96 l31 -14 31 14 -31 14 Z M486 105 v12 q20 14 40 0 v-12 l-20 9 Z M533 98 h3 v20 h-3 Z',
  );
  label('EduBridge', 629, 99, '700 35px ' + sans);
  label('MYANMAR', 628, 129, 'bold 13px ' + sans, green, 5);
  label('CERTIFICATE', 600, 219, '76px ' + serif, ink, 8);
  label('OF COMPLETION', 600, 281, 'bold 21px ' + sans, '#946a2b', 7);
  shape(gold, 'M303 280 h126 v2 H303 Z M771 280 h126 v2 H771 Z');
  label('This certifies that', 600, 346, 'italic 25px ' + serif);
  fitted(data.issuedName, 424, 68, serif, 112, green);
  shape('#cdab68', 'M280 488 H920 V489 H280 Z');
  label('has successfully completed the course', 600, 528, '23px ' + sans);
  fitted(data.issuedCourseTitle, 602, 38, sans, 106, ink);

  // A gold rosette with a graduation ribbon.
  ctx.save();
  ctx.translate(600, 719);
  shape(
    green,
    'M-32 14 L-48 76 L-27 65 L-14 82 L0 29 L14 82 L27 65 L48 76 L32 14 Z',
  );
  ctx.beginPath();
  for (let i = 0; i < 96; i++) {
    const angle = (i * Math.PI) / 48;
    const r = i % 2 ? 51 : 56;
    ctx.lineTo(r * Math.cos(angle), r * Math.sin(angle));
  }
  ctx.closePath();
  ctx.fillStyle = '#d3a44e';
  ctx.fill();
  for (const [radius, color] of [
    [46, '#fff0b8'],
    [43, green],
    [37, '#e6c477'],
    [35, green],
  ] as const) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }
  shape('#ffe3a1', 'M-22 0 L-16 -6 L-5 5 L16 -16 L22 -10 L-5 17 Z');
  ctx.restore();
  label('DATE ISSUED', 304, 705, 'bold 15px ' + sans, '#886024', 3);
  label(issueDate(data.issuedAt), 304, 744, '23px ' + serif);
  label('CERTIFICATE ID', 887, 705, 'bold 15px ' + sans, '#886024', 3);
  label(data.reference, 887, 744, '15px monospace');
}

export async function certificatePdf(data: Certificate) {
  const { PDFDocument, PageSizes } = await import('pdf-lib');
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  drawCertificate(canvas, data, 2.5);
  const pdf = await PDFDocument.create();
  pdf.setTitle('Certificate of completion — ' + data.issuedCourseTitle);
  pdf.setAuthor('EduBridge Myanmar');
  const [short, long] = PageSizes.A4;
  const page = pdf.addPage([long, short]);
  const image = await pdf.embedJpg(canvas.toDataURL('image/jpeg', 0.97));
  page.drawImage(image, { width: long, height: short });
  return new Blob([new Uint8Array(await pdf.save())], {
    type: 'application/pdf',
  });
}
