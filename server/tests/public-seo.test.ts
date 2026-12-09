import { readFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import request from "supertest";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import { configureClientPages } from "../clientPages";

// Test the built initial HTML, not client-injected metadata. Run after a build:
// npm run test:seo
const origin = "https://base-44-kb.replit.app";
const canonical = `${origin}/`;
const app = express();
let document: Document;

beforeAll(async () => {
  configureClientPages(app, path.resolve("dist"));
  const response = await request(app).get("/");
  expect(response.status).toBe(200);
  document = new JSDOM(response.text).window.document;
});

const meta = (name: string) =>
  document.head.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content");

describe("production public SEO signals", () => {
  it("serves exactly one absolute canonical in the initial landing head", () => {
    const links = document.head.querySelectorAll('link[rel="canonical"]');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe(canonical);
    expect(document.querySelector("#prerendered-landing")).not.toBeNull();
    expect(document.querySelector("h1")?.textContent?.trim()).toBeTruthy();
  });

  it.each(["/welcome", "/experience", "/welcome/", "/experience/"])(
    "permanently redirects %s to root in one hop, preserving the query",
    async (alias) => {
      const response = await request(app).get(`${alias}?utm_source=share&lang=hi`);
      expect(response.status).toBe(301);
      expect(response.headers.location).toBe("/?utm_source=share&lang=hi");
    },
  );

  it("provides complete Open Graph and Twitter cards before any JavaScript", () => {
    expect(meta("og:url")).toBe(canonical);
    expect(meta("og:type")).toBe("website");
    expect(meta("og:site_name")).toBe("Kritrima Buddhimattā");
    expect(meta("twitter:card")).toBe("summary_large_image");
    for (const name of ["og:title", "og:description", "og:image:alt", "twitter:image:alt"]) {
      expect(meta(name)?.trim()).toBeTruthy();
    }
    expect(meta("twitter:title")).toBe(meta("og:title"));
    expect(meta("twitter:description")).toBe(meta("og:description"));
    expect(meta("twitter:image")).toBe(meta("og:image"));
  });

  it("serves a real 1200×630 JPEG card rather than the favicon", async () => {
    const imageUrl = new URL(meta("og:image")!);
    expect(imageUrl.origin).toBe(origin);
    expect(imageUrl.pathname).not.toContain("logo");
    const response = await request(app).get(imageUrl.pathname);
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^image\/jpeg/);
    const image = readFileSync(path.join("dist", imageUrl.pathname));
    expect(image.subarray(0, 2).toString("hex")).toBe("ffd8");
    // JPEG SOF markers carry the actual dimensions, not just declared metadata.
    let dimensions: number[] | undefined;
    for (let offset = 2; offset < image.length;) {
      const marker = image.readUInt16BE(offset);
      if ([0xffc0, 0xffc1, 0xffc2].includes(marker)) {
        dimensions = [image.readUInt16BE(offset + 7), image.readUInt16BE(offset + 5)];
        break;
      }
      offset += 2 + image.readUInt16BE(offset + 2);
    }
    expect(dimensions).toEqual([1200, 630]);
    expect(meta("og:image:width")).toBe("1200");
    expect(meta("og:image:height")).toBe("630");
  });

  it("declares connected WebSite and Organization identities with a reachable logo", async () => {
    const scripts = document.head.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    const data = JSON.parse(scripts[0].textContent!);
    expect(data["@context"]).toBe("https://schema.org");
    const website = data["@graph"].find((entity: { "@type": string }) => entity["@type"] === "WebSite");
    const organization = data["@graph"].find((entity: { "@type": string }) => entity["@type"] === "Organization");
    for (const entity of [website, organization]) {
      expect(entity.url).toBe(canonical);
      expect(entity.name).toBe("Kritrima Buddhimattā");
      expect(entity.description.trim()).toBeTruthy();
      expect(new URL(entity["@id"]).origin).toBe(origin);
      expect(entity.aggregateRating).toBeUndefined();
      expect(entity.sameAs).toBeUndefined(); // No verified social profiles.
    }
    expect(website.publisher["@id"]).toBe(organization["@id"]);
    const logoUrl = new URL(organization.logo.url);
    expect(logoUrl.origin).toBe(origin);
    const response = await request(app).get(logoUrl.pathname);
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^image\/png/);
  });

  it("lists only the canonical landing URL in the crawlable sitemap", async () => {
    const response = await request(app).get("/sitemap.xml");
    expect(response.status).toBe(200);
    const sitemap = new JSDOM(response.text, { contentType: "text/xml" }).window.document;
    expect([...sitemap.querySelectorAll("loc")].map((node) => node.textContent)).toEqual([canonical]);
    const robots = await request(app).get("/robots.txt");
    expect(robots.status).toBe(200);
    expect(robots.text).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });

  it.each(["/classic", "/reset-password", "/admin/jargon-gaps"])(
    "does not give %s the landing canonical or prerendered content",
    async (route) => {
      const response = await request(app).get(route);
      expect(response.status).toBe(200);
      const page = new JSDOM(response.text).window.document;
      expect(page.querySelector('link[rel="canonical"]')).toBeNull();
      expect(page.querySelector('meta[property="og:url"]')).toBeNull();
      expect(page.querySelector("#prerendered-landing")).toBeNull();
    },
  );

  it.each(["/index.html", "/index.landing.html", "/index.landing.html/", "/not-a-page"])(
    "does not expose %s as another indexable landing document",
    async (route) => {
      expect((await request(app).get(route)).status).toBe(404);
    },
  );
});
