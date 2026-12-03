const PRIVATE_IPV4_REGEX =
  /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/;

/**
 * Validates that a URL uses http/https and does not target local/private network addresses.
 */
export function parseSafePublicUrl(rawUrl) {
  let trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('URL is required');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    PRIVATE_IPV4_REGEX.test(host)
  ) {
    throw new Error('Local or private network URLs are not allowed');
  }

  return parsed;
}

/**
 * Infers QueueMe media category and friendly platform name from a URL.
 */
export function inferCategoryAndPlatform(parsedUrl) {
  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsedUrl.pathname.toLowerCase();

  if (host === 'youtu.be' || host.endsWith('youtube.com')) {
    return { type: 'video', platform: 'YouTube' };
  }
  if (host.includes('vimeo.com') || host.includes('twitch.tv')) {
    return { type: 'video', platform: host.includes('vimeo') ? 'Vimeo' : 'Twitch' };
  }
  if (host.includes('imdb.com')) {
    return { type: 'movie', platform: 'IMDb' };
  }
  if (
    host.includes('netflix.com') ||
    host.includes('letterboxd.com') ||
    host.includes('rottentomatoes.com') ||
    host.includes('themoviedb.org')
  ) {
    const label = host.split('.')[0];
    return { type: 'movie', platform: label.charAt(0).toUpperCase() + label.slice(1) };
  }
  if (
    host.includes('spotify.com') ||
    host.includes('podcasts.apple.com') ||
    host.includes('audible.com') ||
    host.includes('soundcloud.com')
  ) {
    return {
      type: 'audio',
      platform: host.includes('spotify')
        ? 'Spotify'
        : host.includes('apple')
        ? 'Apple Podcasts'
        : host.includes('audible')
        ? 'Audible'
        : 'SoundCloud',
    };
  }
  if (
    host.includes('coursera.org') ||
    host.includes('udemy.com') ||
    host.includes('edx.org') ||
    host.includes('khanacademy.org') ||
    host.includes('pluralsight.com')
  ) {
    const label = host.split('.')[0];
    return { type: 'course', platform: label.charAt(0).toUpperCase() + label.slice(1) };
  }
  if (
    host.includes('goodreads.com') ||
    host.includes('books.google.') ||
    (host.includes('amazon.') && path.includes('/dp/'))
  ) {
    return {
      type: 'book',
      platform: host.includes('goodreads') ? 'Goodreads' : 'Amazon / Print',
    };
  }

  const cleanHost = host.split('.')[0] || host;
  return {
    type: 'article',
    platform: cleanHost.charAt(0).toUpperCase() + cleanHost.slice(1),
  };
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .trim();
}

function extractMetaTag(html, keys) {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      'i'
    );
    const match = html.match(re1) || html.match(re2);
    if (match?.[1]) {
      return decodeHtmlEntities(match[1]);
    }
  }
  return '';
}

function resolveCoverUrl(rawImage, baseOrigin) {
  if (!rawImage) return '';
  try {
    return new URL(rawImage, baseOrigin).toString();
  } catch {
    return '';
  }
}

/**
 * Formats ISO-8601 duration strings (e.g., PT2H28M -> "2h 28m", PT45M -> "45 min").
 */
function formatIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return '';
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return '';
  const hours = parseInt(match[1] || '0', 10);
  const mins = parseInt(match[2] || '0', 10);
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  if (mins > 0) return `${mins} min`;
  return '';
}

function extractPersonName(field) {
  if (!field) return '';
  const list = Array.isArray(field) ? field : [field];
  for (const entry of list) {
    if (typeof entry === 'string' && entry.trim()) return entry.trim();
    if (entry && typeof entry.name === 'string' && entry.name.trim()) return entry.name.trim();
  }
  return '';
}

/**
 * Extracts creator (director/author) and duration from JSON-LD <script> blocks.
 */
function extractJsonLdMetadata(html) {
  const result = { creator: '', duration: '' };
  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const obj of items) {
        if (!obj || typeof obj !== 'object') continue;
        if (!result.creator) {
          result.creator =
            extractPersonName(obj.director) ||
            extractPersonName(obj.author) ||
            extractPersonName(obj.creator);
        }
        if (!result.duration && typeof obj.duration === 'string') {
          result.duration = formatIsoDuration(obj.duration);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return result;
}

/**
 * Shared oEmbed fetcher for providers like YouTube and Spotify.
 */
async function fetchOembed(oembedEndpoint, targetUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${oembedEndpoint}?url=${encodeURIComponent(targetUrl)}&format=json`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches and extracts title, creator, platform, coverImage, duration, and inferred type from a public URL.
 */
export async function fetchUrlMetadata(rawUrl) {
  const parsed = parseSafePublicUrl(rawUrl);
  const { type, platform } = inferCategoryAndPlatform(parsed);

  // 1. YouTube & Spotify oEmbed (fast & reliable)
  if (platform === 'YouTube') {
    const data = await fetchOembed('https://www.youtube.com/oembed', parsed.toString());
    if (data) {
      return {
        url: parsed.toString(),
        type: 'video',
        title: data.title || '',
        creator: data.author_name || '',
        platform: 'YouTube',
        coverImage: data.thumbnail_url || '',
        duration: '',
      };
    }
  }

  if (platform === 'Spotify') {
    const data = await fetchOembed('https://open.spotify.com/oembed', parsed.toString());
    if (data) {
      return {
        url: parsed.toString(),
        type: 'audio',
        title: data.title || '',
        creator: data.provider_name || 'Spotify',
        platform: 'Spotify',
        coverImage: data.thumbnail_url || '',
        duration: '',
      };
    }
  }

  // 2. General HTML OpenGraph / Twitter / JSON-LD extraction
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; QueueMeBot/1.0; +https://queueme.app)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    // Re-validate final URL after redirects to prevent open-redirect SSRF
    if (res.url) {
      parseSafePublicUrl(res.url);
    }

    if (!res.ok) {
      return { url: parsed.toString(), type, platform, title: '', creator: '', coverImage: '', duration: '' };
    }

    const html = (await res.text()).slice(0, 250000);
    const jsonLd = extractJsonLdMetadata(html);

    let title =
      extractMetaTag(html, ['og:title', 'twitter:title']) ||
      decodeHtmlEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');

    if (platform === 'IMDb' && title) {
      title = title.replace(/\s*-\s*IMDb$/i, '').trim();
    }

    const rawImage = extractMetaTag(html, ['og:image', 'twitter:image', 'twitter:image:src']);
    const coverImage = resolveCoverUrl(rawImage, parsed.origin);

    const creator =
      extractMetaTag(html, ['author', 'article:author', 'twitter:creator']) || jsonLd.creator;
    const siteName = extractMetaTag(html, ['og:site_name']);

    return {
      url: parsed.toString(),
      type,
      title: title.slice(0, 300),
      creator: creator.slice(0, 150),
      platform: siteName ? siteName.slice(0, 100) : platform,
      coverImage,
      duration: jsonLd.duration,
    };
  } catch (err) {
    if (err.message === 'Local or private network URLs are not allowed') {
      throw err;
    }
    return { url: parsed.toString(), type, platform, title: '', creator: '', coverImage: '', duration: '' };
  } finally {
    clearTimeout(timer);
  }
}
