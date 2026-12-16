import assert from "node:assert/strict";
import test from "node:test";
import { fetchPublicPracticalSources } from "./publicPracticalSources";

test("les sources publiques restent inactives sans configuration", async () => {
  const previous = process.env.BURKINAWATCH_PUBLIC_SOURCES;
  delete process.env.BURKINAWATCH_PUBLIC_SOURCES;

  try {
    assert.deepEqual(await fetchPublicPracticalSources("boucherie"), {
      places: [],
      items: [],
      sources: [],
    });
  } finally {
    if (previous === undefined) delete process.env.BURKINAWATCH_PUBLIC_SOURCES;
    else process.env.BURKINAWATCH_PUBLIC_SOURCES = previous;
  }
});

test("les URLs non publiques ou les configurations invalides sont ignorées", async () => {
  const previous = process.env.BURKINAWATCH_PUBLIC_SOURCES;
  process.env.BURKINAWATCH_PUBLIC_SOURCES = JSON.stringify([
    { name: "Serveur local", url: "http://127.0.0.1:8080/feed.xml", format: "rss" },
    { name: "URL non supportée", url: "file:///tmp/feed.xml", format: "rss" },
  ]);

  try {
    assert.deepEqual(await fetchPublicPracticalSources(), {
      places: [],
      items: [],
      sources: [],
    });
  } finally {
    if (previous === undefined) delete process.env.BURKINAWATCH_PUBLIC_SOURCES;
    else process.env.BURKINAWATCH_PUBLIC_SOURCES = previous;
  }
});

test("un flux marchand Lapelle est indexé et filtré avec des requêtes françaises naturelles", async () => {
  const previousSources = process.env.BURKINAWATCH_PUBLIC_SOURCES;
  const previousFetch = globalThis.fetch;
  const feedUrl = "https://lapelle.example/public/shops?fixture=natural-language";
  process.env.BURKINAWATCH_PUBLIC_SOURCES = JSON.stringify([
    { name: "Lapelle", url: feedUrl, format: "json", defaultPlaceType: "shop" },
  ]);
  const payload = {
    data: [
      {
        id: "shop-coiffure",
        name: "Salon Awa",
        description: "Coiffure et soins capillaires",
        shopUrl: "https://lapelle.example/boutiques/salon-awa",
        gps: { lat: 12.3714, lng: -1.5197 },
        services: ["Coiffure", "Tresses"],
        keywords: ["coiffeur", "salon de beauté"],
        category: "Beauté",
      },
      {
        id: "shop-sacs",
        name: "Atelier Wendpanga",
        description: "Accessoires fabriqués localement",
        shopUrl: "https://lapelle.example/boutiques/atelier-wendpanga",
        coordinates: { latitude: 12.36, longitude: -1.53 },
        products: [{ name: "Sac à dos", description: "Modèle scolaire résistant" }],
        keywords: ["sac", "cartable"],
        category: "Maroquinerie",
      },
    ],
  };
  globalThis.fetch = async (input) => {
    if (String(input) === feedUrl) {
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("", { status: 503 });
  };

  try {
    const coiffure = await fetchPublicPracticalSources("Je cherche un coiffeur");
    assert.equal(coiffure.places.length, 1);
    assert.equal(coiffure.places[0].name, "Salon Awa");
    assert.equal(coiffure.places[0].website, "https://lapelle.example/boutiques/salon-awa");
    assert.match(String(coiffure.places[0].tags.services), /Tresses/);
    assert.match(coiffure.items[0].description, /coiffeur/);
    assert.equal(coiffure.items[0].sourceUrl, "https://lapelle.example/boutiques/salon-awa");

    const sacs = await fetchPublicPracticalSources("Je vais acheter un sac à dos");
    assert.equal(sacs.places.length, 1);
    assert.equal(sacs.places[0].name, "Atelier Wendpanga");
    assert.match(String(sacs.places[0].tags.products), /Sac à dos/);
    assert.equal(sacs.items[0].title, "Atelier Wendpanga");
  } finally {
    if (previousSources === undefined) delete process.env.BURKINAWATCH_PUBLIC_SOURCES;
    else process.env.BURKINAWATCH_PUBLIC_SOURCES = previousSources;
    globalThis.fetch = previousFetch;
  }
});