import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const TEMPLATES_DIR = path.resolve(UPLOADS_DIR, 'templates');
const PHOTOS_DIR = path.resolve(UPLOADS_DIR, 'photos');
const BRANDING_DIR = path.resolve(UPLOADS_DIR, 'branding');

for (const dir of [UPLOADS_DIR, TEMPLATES_DIR, PHOTOS_DIR, BRANDING_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function resolveConfinedPath(baseDir: string, filename: string): string | null {
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    return null;
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

export function savePdfTemplateFromBase64(base64Data: string, originalName: string): {
  storedName: string;
  cleanOriginalName: string;
} {
  const cleaned = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    throw new Error('PDF template must be between 1 byte and 5 MB.');
  }
  // Verify %PDF- magic bytes
  if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Uploaded file is not a valid PDF document.');
  }
  const storedName = `tpl_${crypto.randomUUID()}.pdf`;
  const target = resolveConfinedPath(TEMPLATES_DIR, storedName);
  if (!target) throw new Error('Invalid upload target path.');
  fs.writeFileSync(target, buf);
  const cleanOriginalName = path.basename(originalName || 'template.pdf').replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120);
  return { storedName, cleanOriginalName };
}

export function getTemplatePath(storedName: string): string | null {
  return resolveConfinedPath(TEMPLATES_DIR, storedName);
}

export function deleteTemplateFile(storedName: string | null): void {
  if (!storedName) return;
  const target = resolveConfinedPath(TEMPLATES_DIR, storedName);
  if (target && fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

export function saveResidentPhotoFromBase64(base64Data: string): string {
  const cleaned = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
    throw new Error('Resident photo must be 2 MB or smaller.');
  }
  let ext = '';
  // PNG signature
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    ext = 'png';
  } else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    ext = 'jpg';
  } else {
    throw new Error('Photo must be a valid PNG or JPEG image.');
  }
  const storedName = `res_${crypto.randomUUID()}.${ext}`;
  const target = resolveConfinedPath(PHOTOS_DIR, storedName);
  if (!target) throw new Error('Invalid photo path.');
  fs.writeFileSync(target, buf);
  return storedName;
}

export function getPhotoPath(storedName: string): string | null {
  return resolveConfinedPath(PHOTOS_DIR, storedName);
}

export function deletePhotoFile(storedName: string | null): void {
  if (!storedName) return;
  const target = resolveConfinedPath(PHOTOS_DIR, storedName);
  if (target && fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

/**
 * Validate and persist custom barangay logo (PNG, JPEG, or WEBP only — never SVG to avoid XSS).
 */
export function saveBarangayLogoFromBase64(base64Data: string): string {
  const cleaned = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
    throw new Error('Barangay logo must be 2 MB or smaller.');
  }
  let ext = '';
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    ext = 'png';
  } else if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    ext = 'jpg';
  } else if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    ext = 'webp';
  } else {
    throw new Error('Logo must be a valid PNG, JPEG, or WEBP image (SVG is not permitted).');
  }
  const storedName = `logo_${crypto.randomUUID()}.${ext}`;
  const target = resolveConfinedPath(BRANDING_DIR, storedName);
  if (!target) throw new Error('Invalid logo target path.');
  fs.writeFileSync(target, buf);
  return storedName;
}

export function getBrandingLogoPath(storedName: string): string | null {
  return resolveConfinedPath(BRANDING_DIR, storedName);
}

export function deleteBrandingLogoFile(storedName: string | null): void {
  if (!storedName) return;
  const target = resolveConfinedPath(BRANDING_DIR, storedName);
  if (target && fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

export async function generateFilledPdfCertificate(params: {
  templateFile: string | null;
  documentName: string;
  reqCode: string;
  residentName: string;
  residentAddress: string;
  resType: string;
  purpose: string;
  purposeType: string;
  issuedDate: string;
  validity: string;
  orNo: string;
  cedulaNo: string;
  amount: number;
  isBypass: boolean;
  officialName: string;
  officialPosition: string;
  branding?: {
    barangayName: string;
    municipality: string;
    province: string;
    address: string;
    logoFile?: string | null;
  };
}): Promise<Uint8Array> {
  const bName = params.branding?.barangayName || 'Barangay San Isidro';
  const bMunicipality = params.branding?.municipality || 'Calauan';
  const bProvince = params.branding?.province || 'Laguna';

  // If an uploaded fillable PDF template exists, fill matching AcroForm fields!
  if (params.templateFile) {
    const tplPath = getTemplatePath(params.templateFile);
    if (tplPath && fs.existsSync(tplPath)) {
      const existingBytes = fs.readFileSync(tplPath);
      const pdfDoc = await PDFDocument.load(existingBytes, { ignoreEncryption: true });
      try {
        const form = pdfDoc.getForm();
        const fieldMap: Record<string, string> = {
          name: params.residentName,
          fullName: params.residentName,
          residentName: params.residentName,
          address: params.residentAddress,
          purpose: params.purpose,
          purposeType: params.purposeType,
          date: params.issuedDate,
          issuedDate: params.issuedDate,
          validity: params.validity,
          orNo: params.orNo,
          cedulaNo: params.cedulaNo,
          reqCode: params.reqCode,
          official: params.officialName,
          officialName: params.officialName,
          position: params.officialPosition,
          barangay: bName,
          municipality: bMunicipality,
          province: bProvince,
          amount: params.isBypass ? 'WAIVED (BYPASS)' : `PHP ${params.amount.toFixed(2)}`,
        };
        for (const field of form.getFields()) {
          const fname = field.getName();
          const normalized = fname.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
          for (const [k, v] of Object.entries(fieldMap)) {
            if (k.toLowerCase() === normalized || normalized.includes(k.toLowerCase())) {
              try {
                form.getTextField(fname).setText(v);
              } catch {
                // ignore non-text fields
              }
              break;
            }
          }
        }
      } catch {
        // Template may not contain interactive AcroForm fields
      }
      return pdfDoc.save();
    }
  }

  // Otherwise generate a clean official barangay certificate PDF dynamically
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const { width, height } = page.getSize();

  const safePdfText = (input: string) =>
    String(input || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ').replace(/\s+/g, ' ').trim();

  const drawCentered = (text: string, y: number, size: number, bold = false, color = rgb(0.06, 0.13, 0.22)) => {
    const clean = safePdfText(text);
    const f = bold ? fontBold : fontReg;
    const tw = f.widthOfTextAtSize(clean, size);
    page.drawText(clean, { x: Math.max(54, (width - tw) / 2), y, size, font: f, color });
  };

  // Frame border
  page.drawRectangle({ x: 38, y: 38, width: width - 76, height: height - 76, borderWidth: 1.5, borderColor: rgb(0.06, 0.13, 0.22) });
  page.drawRectangle({ x: 44, y: 44, width: width - 88, height: height - 88, borderWidth: 0.5, borderColor: rgb(0.58, 0.64, 0.72) });

  // Embed uploaded PNG/JPEG logo on the left of the letterhead if present
  if (params.branding?.logoFile) {
    const logoPath = getBrandingLogoPath(params.branding.logoFile);
    if (logoPath && fs.existsSync(logoPath)) {
      try {
        const logoBytes = fs.readFileSync(logoPath);
        let embedded = null;
        if (params.branding.logoFile.endsWith('.png')) {
          embedded = await pdfDoc.embedPng(logoBytes);
        } else if (params.branding.logoFile.endsWith('.jpg')) {
          embedded = await pdfDoc.embedJpg(logoBytes);
        }
        if (embedded) {
          page.drawImage(embedded, { x: 68, y: height - 138, width: 58, height: 58 });
        }
      } catch {
        // Skip unsupported logo encoding gracefully
      }
    }
  }

  drawCentered('Republic of the Philippines', height - 82, 11);
  drawCentered(`Province of ${bProvince} · Municipality of ${bMunicipality}`, height - 98, 10.5);
  drawCentered(bName.toUpperCase(), height - 120, 17, true);
  drawCentered('OFFICE OF THE PUNONG BARANGAY', height - 138, 10.5, true, rgb(0.11, 0.31, 0.85));

  page.drawLine({ start: { x: 70, y: height - 154 }, end: { x: width - 70, y: height - 154 }, thickness: 1, color: rgb(0.06, 0.13, 0.22) });

  drawCentered(params.documentName.toUpperCase(), height - 205, 19, true);
  drawCentered(`Control No.: ${params.reqCode}`, height - 226, 9.5, false, rgb(0.39, 0.45, 0.55));

  const bodyX = 76;
  const maxWidth = width - 152;
  const wrapText = (text: string, size: number) => {
    const words = safePdfText(text).split(' ');
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (fontReg.widthOfTextAtSize(test, size) > maxWidth) {
        if (current) lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  let y = height - 280;
  page.drawText('TO WHOM IT MAY CONCERN:', { x: bodyX, y, size: 11.5, font: fontBold, color: rgb(0.06, 0.13, 0.22) });
  y -= 32;

  const p1 = `This is to certify that ${params.residentName}, registered as a ${params.resType} with recorded address at ${params.residentAddress}, is personally known to be of good standing and has no derogatory record on file in this Barangay as of the date of issuance.`;
  for (const line of wrapText(p1, 11.5)) {
    page.drawText(line, { x: bodyX, y, size: 11.5, font: fontReg, color: rgb(0.12, 0.16, 0.23) });
    y -= 20;
  }
  y -= 14;

  const p2 = `This ${params.documentName} is issued upon the request of the above-named person for the purpose of: ${params.purpose} (${params.purposeType}).`;
  for (const line of wrapText(p2, 11.5)) {
    page.drawText(line, { x: bodyX, y, size: 11.5, font: fontReg, color: rgb(0.12, 0.16, 0.23) });
    y -= 20;
  }
  y -= 14;

  const p3 = `Issued this ${params.issuedDate} at the Office of the Punong Barangay, ${bName}, ${bMunicipality}, ${bProvince}. Valid until ${params.validity}.`;
  for (const line of wrapText(p3, 11.5)) {
    page.drawText(line, { x: bodyX, y, size: 11.5, font: fontReg, color: rgb(0.12, 0.16, 0.23) });
    y -= 20;
  }

  // Signatory block
  const sigY = 235;
  page.drawLine({ start: { x: width - 270, y: sigY + 18 }, end: { x: width - 76, y: sigY + 18 }, thickness: 0.9, color: rgb(0.06, 0.13, 0.22) });
  page.drawText(safePdfText(params.officialName.toUpperCase()), { x: width - 260, y: sigY, size: 11, font: fontBold, color: rgb(0.06, 0.13, 0.22) });
  page.drawText(safePdfText(params.officialPosition), { x: width - 260, y: sigY - 15, size: 9.5, font: fontReg, color: rgb(0.39, 0.45, 0.55) });

  // Receipt / Cedula metadata block
  const metaY = 140;
  const metaLines = [
    `Request Control No.: ${params.reqCode}`,
    `Official Receipt No.: ${params.orNo || (params.isBypass ? 'WAIVED (BYPASS)' : 'EXEMPT / FREE')}`,
    `Community Tax Cert. (Cedula): ${params.cedulaNo || 'Bypassed / N/A'}`,
    `Amount Paid: ${params.isBypass ? 'PHP 0.00 (Approved Fee Waiver)' : `PHP ${params.amount.toFixed(2)}`}`,
    `Valid Until: ${params.validity}`,
  ];
  metaLines.forEach((line, idx) => {
    page.drawText(safePdfText(line), { x: bodyX, y: metaY - idx * 14, size: 8.8, font: fontReg, color: rgb(0.35, 0.4, 0.48) });
  });

  drawCentered(`Not valid without the official dry seal of ${bName}.`, 60, 8.5, false, rgb(0.45, 0.5, 0.58));

  return pdfDoc.save();
}
