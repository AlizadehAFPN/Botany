/**
 * The editors' live preview: Markdown compiled in the browser by the same code that publishes
 * (packages/content-core), with problems in Persian. Unlike publishing it never stops at a
 * problem: a missing image shows as its caption and is listed below the text.
 */
import { IMAGE_EXTENSIONS } from "@core/compile";
import type { DraftImage } from "@core/draft";
import { compileMarkdown } from "@core/markdown";
import { extnameKey, joinKey } from "@core/paths";
import type { RichText } from "@core/types";

export interface Preview {
  blocks: RichText;
  problems: string[];
}

const CALLOUTS = "تعریف، نکته، جزوه، مهم، هشدار، مثال، ترفند";

function persian(message: string): string {
  let m: RegExpMatchArray | null;
  if ((m = message.match(/^Unknown callout "\[!(.+?)\]"/))) return `کادر «${m[1]}» شناخته نشد و «نکته» نشان داده می‌شود. یکی از این‌ها را بنویس: ${CALLOUTS}.`;
  if (/^(Inline )?HTML is not supported/.test(message)) return "HTML پشتیبانی نمی‌شود و در اپ دیده نمی‌شود.";
  if (/^Unsupported Markdown element/.test(message)) return "بخشی از متن قالبی دارد که اپ نشان نمی‌دهد و کنار گذاشته می‌شود.";
  if (/^Images inside headings or table cells/.test(message)) return "عکس داخل تیتر یا جدول در اپ دیده نمی‌شود؛ آن را در خطی جدا بگذار.";
  return message;
}

export function previewMarkdown(text: string, dir: string, images: Map<string, DraftImage>): Preview {
  const problems: string[] = [];
  if (!text.trim()) return { blocks: [], problems };
  const blocks = compileMarkdown(text, {
    resolveImage: (src) => {
      const missing = (why: string) => {
        problems.push(why);
        return { asset: `missing:${src}`, width: 4, height: 3 };
      };
      if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return missing(`عکس از اینترنت (${src}) در اپ آفلاین دیده نمی‌شود؛ خودِ عکس را بارگذاری کن.`);
      let path = src;
      try {
        path = decodeURI(src);
      } catch {
        // Written by hand with a stray %: look it up as written.
      }
      const key = joinKey(dir, path);
      if (!key) return missing(`آدرس عکس «${src}» درست نیست.`);
      if (!(IMAGE_EXTENSIONS as readonly string[]).includes(extnameKey(key))) return missing(`«${src}» عکس نیست.`);
      const image = images.get(key);
      if (!image) return missing(`عکس «${src}» در این درس نیست. از دکمهٔ عکس بارگذاری‌اش کن یا آدرسش را درست کن.`);
      return { asset: key, width: image.width, height: image.height };
    },
    warn: (message) => problems.push(persian(message)),
  });
  return { blocks, problems: [...new Set(problems)] };
}
