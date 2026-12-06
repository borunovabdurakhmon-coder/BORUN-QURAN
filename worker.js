let tokenCache = { value: null, expiresAt: 0 };
let russianTranslationCache = { id: null, name: null, expiresAt: 0 };

const API_BASE = "https://apis.quran.foundation/content/api/v4";
const AUTH_BASE = "https://oauth2.quran.foundation";

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=900",
      ...corsHeaders(origin)
    }
  });
}

async function getAccessToken(env) {
  if (tokenCache.value && Date.now() < tokenCache.expiresAt - 60000) {
    return tokenCache.value;
  }
  if (!env.QF_CLIENT_ID || !env.QF_CLIENT_SECRET) {
    throw new Error("На сервере не заданы QF_CLIENT_ID и QF_CLIENT_SECRET.");
  }
  const credentials = btoa(env.QF_CLIENT_ID + ":" + env.QF_CLIENT_SECRET);
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    scope: "content.quran.read content.translations.read"
  });
  const response = await fetch(AUTH_BASE + "/oauth2/token", {
    method: "POST",
    headers: {
      "Authorization": "Basic " + credentials,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });
  if (!response.ok) {
    throw new Error("Quran Foundation не выдал токен (" + response.status + "). Проверьте серверные секреты и разрешения приложения.");
  }
  const data = await response.json();
  tokenCache = {
    value: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000
  };
  return tokenCache.value;
}

async function apiGet(path, env) {
  const token = await getAccessToken(env);
  const response = await fetch(API_BASE + path, {
    headers: {
      "x-auth-token": token,
      "x-client-id": env.QF_CLIENT_ID
    }
  });
  if (response.status === 401) {
    tokenCache = { value: null, expiresAt: 0 };
    const retryToken = await getAccessToken(env);
    const retry = await fetch(API_BASE + path, {
      headers: {
        "x-auth-token": retryToken,
        "x-client-id": env.QF_CLIENT_ID
      }
    });
    if (!retry.ok) throw new Error("Ошибка Content API: " + retry.status);
    return retry.json();
  }
  if (!response.ok) throw new Error("Ошибка Content API: " + response.status);
  return response.json();
}

async function getRussianTranslation(env) {
  if (russianTranslationCache.id && Date.now() < russianTranslationCache.expiresAt) {
    return russianTranslationCache;
  }
  const data = await apiGet("/resources/translations?language=ru", env);
  const resources = Array.isArray(data.translations) ? data.translations : [];
  const russian = resources.find(item =>
    String(item.language_name || "").toLowerCase() === "russian" ||
    String(item.slug || "").toLowerCase().startsWith("ru-")
  );
  if (!russian) {
    throw new Error("В каталоге Quran Foundation сейчас не найден русский перевод. Не будем подставлять непроверенный текст.");
  }
  russianTranslationCache = {
    id: russian.id,
    name: russian.name,
    expiresAt: Date.now() + 6 * 60 * 60 * 1000
  };
  return russianTranslationCache;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "*";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    const url = new URL(request.url);
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, origin);

    const match = url.pathname.match(/^\/api\/surah\/(\d{1,3})\/?$/);
    if (!match) return json({ error: "Not found" }, 404, origin);

    const chapter = Number(match[1]);
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 114) {
      return json({ error: "Номер суры должен быть от 1 до 114." }, 400, origin);
    }

    try {
      const russian = await getRussianTranslation(env);
      const verses = [];
      let page = 1;
      let totalPages = 1;

      do {
        const query = new URLSearchParams({
          translations: String(russian.id) + ",57",
          fields: "text_uthmani",
          per_page: "50",
          page: String(page)
        });
        const data = await apiGet("/verses/by_chapter/" + chapter + "?" + query.toString(), env);
        const batch = Array.isArray(data.verses) ? data.verses : [];
        for (const verse of batch) {
          const translations = Array.isArray(verse.translations) ? verse.translations : [];
          const ru = translations.find(item => Number(item.resource_id) === Number(russian.id));
          const translit = translations.find(item => Number(item.resource_id) === 57);
          verses.push({
            verse_key: verse.verse_key,
            verse_number: verse.verse_number,
            arabic: verse.text_uthmani || "",
            translation: ru ? ru.text : "",
            transliteration: translit ? translit.text : ""
          });
        }
        totalPages = data.pagination && Number(data.pagination.total_pages) || 1;
        page += 1;
      } while (page <= totalPages && page <= 20);

      if (!verses.length) {
        return json({ error: "Источник не вернул аяты для этой суры." }, 502, origin);
      }

      return json({
        chapter,
        translation_name: russian.name,
        transliteration_resource: 57,
        verses
      }, 200, origin);
    } catch (error) {
      return json({ error: error && error.message ? error.message : "Не удалось получить данные." }, 502, origin);
    }
  }
};
