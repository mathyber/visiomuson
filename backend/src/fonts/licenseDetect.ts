import { openSync } from 'fontkit';

export interface DetectedFontLicense {
  detectedLicense?: string;
  detectedLicenseUrl?: string;
}

const MAX_TEXT_LENGTH = 2000;
const MAX_URL_LENGTH = 500;

function firstValue(record: Record<string, string> | undefined): string | undefined {
  if (!record) return undefined;
  return record.en ?? Object.values(record)[0];
}

/**
 * Reads the license description/URL embedded in the font's own `name` table (nameID 13/14).
 * This is metadata the font author wrote into the file — not a verification of the admin's
 * declared licenseType, just something to display side by side so a mismatch is easy to spot.
 * Best-effort: many fonts (especially proprietary ones) don't fill these fields in at all.
 */
export function detectEmbeddedFontLicense(filePath: string): DetectedFontLicense {
  try {
    const font = openSync(filePath) as unknown as {
      name?: {
        records?: {
          license?: Record<string, string>;
          licenseURL?: Record<string, string>;
        };
      };
    };

    const records = font.name?.records;
    const license = firstValue(records?.license);
    const licenseUrl = firstValue(records?.licenseURL);

    return {
      detectedLicense: license ? license.slice(0, MAX_TEXT_LENGTH) : undefined,
      detectedLicenseUrl: licenseUrl ? licenseUrl.slice(0, MAX_URL_LENGTH) : undefined,
    };
  } catch {
    // Malformed/unusual font internals shouldn't block the upload — this is a display-only aid.
    return {};
  }
}
