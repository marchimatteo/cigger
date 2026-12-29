const API_BASE = "https://put.anticorruzione.it/";
const ALLOWED_ORIGINS = [
    "https://marchimatteo.github.io.it",
    "http://localhost:63342"
];

export default {
    async fetch(request) {
        const origin = request.headers.get("Origin");
        const isAllowed = ALLOWED_ORIGINS.includes(origin);

        const corsHeaders = {
            "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
            "Vary": "Origin",
        };
        if (isAllowed) {
            corsHeaders["Access-Control-Allow-Origin"] = origin;
        }

        // Preflight
        if (request.method === "OPTIONS") {
            return new Response(null, { headers: corsHeaders });
        }

        // Blocca le richieste da origini non autorizzate
        if (!isAllowed) {
            return new Response("Origin non consentita", { status: 403 });
        }

        const url = new URL(request.url);
        const target = API_BASE + url.pathname + url.search;

        const headers = new Headers(request.headers);
        headers.delete("Origin");
        headers.delete("Referer");
        headers.delete("Cookie");

        const upstream = await fetch(target, {
            method: request.method,
            headers,
            body: ["GET", "HEAD"].includes(request.method) ? null : request.body,
        });

        const response = new Response(upstream.body, upstream);
        for (const [k, v] of Object.entries(corsHeaders)) {
            response.headers.set(k, v);
        }
        return response;
    },
};