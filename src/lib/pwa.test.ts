import { describe, expect, it } from "vitest";
import { navegadorIphone, urlBase } from "./pwa";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

describe("navegadorIphone", () => {
  it.each([
    ["Chrome do iPhone", `${IPHONE} CriOS/140.0.7339.101 Mobile/15E148 Safari/604.1`, "chrome"],
    ["Safari do iPhone", `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`, "safari"],
    ["Firefox do iPhone", `${IPHONE} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`, null],
    ["Edge do iPhone", `${IPHONE} Version/18.0 EdgiOS/140.0 Mobile/15E148 Safari/604.1`, null],
    ["navegador embutido", `${IPHONE} Mobile/15E148 Instagram 390.0`, null],
    ["Chrome do Android", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", null],
    ["Safari do Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15", null],
  ])("%s", (_nome, userAgent, esperado) => {
    expect(navegadorIphone(userAgent)).toBe(esperado);
  });
});

describe("urlBase", () => {
  it("aceita URL e ignora valor ausente ou inválido", () => {
    expect(urlBase("https://app.example.com")?.href).toBe("https://app.example.com/");
    expect(urlBase(undefined)).toBeUndefined();
    expect(urlBase("")).toBeUndefined();
    expect(urlBase("app.example.com")).toBeUndefined();
  });
});
