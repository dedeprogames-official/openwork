import { describe, expect, test } from "bun:test"
import catalog from "../src/i18n/catalog"
import { detect, key, LOCALES, setLocale, t, tn } from "../src/i18n"
import { ago, day, truncate } from "../src/work/format"

const params = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).toSorted()

describe("translations", () => {
  test("the catalog is in step with the code", async () => {
    const extracted = Bun.spawnSync(["bun", "script/i18n.ts", "extract"], { cwd: import.meta.dir + "/.." })
    expect(extracted.exitCode).toBe(0)
    const fresh = (await import(`../src/i18n/catalog.ts?${Date.now()}`)).default
    expect(Object.keys(fresh).toSorted()).toEqual(Object.keys(catalog).toSorted())
  })

  test.each(LOCALES.filter((item) => item.code !== "en").map((item) => [item.code] as const))(
    "%s translates every text and keeps its placeholders",
    async (code) => {
      const table: Record<string, string> = (await import(`../src/i18n/locales/${code}.ts`)).default
      expect(Object.keys(catalog).filter((hash) => !(hash in table))).toEqual([])
      expect(Object.keys(table).filter((hash) => !(hash in catalog))).toEqual([])
      for (const [hash, english] of Object.entries(catalog))
        expect({ hash, english, params: params(table[hash] ?? "") }).toEqual({ hash, english, params: params(english) })
    },
  )

  test("every key is the hash of its English text", () => {
    for (const [hash, english] of Object.entries(catalog)) expect(key(english)).toBe(hash)
  })
})

describe("t", () => {
  test("switches language and falls back to English", async () => {
    await setLocale("br")
    expect(t("Your Day")).not.toBe("Your Day")
    expect(t("not a translated text")).toBe("not a translated text")
    expect(tn(2, "{count} agent", "{count} agents")).toContain("2")
    await setLocale("en")
    expect(t("Your Day")).toBe("Your Day")
    expect(tn(1, "{count} agent", "{count} agents")).toBe("1 agent")
  })

  test("formats dates and relative times in the language", async () => {
    const time = new Date(2026, 9, 10, 15, 0).getTime()
    await setLocale("br")
    expect(day(time).toLowerCase()).toContain("outubro")
    await setLocale("ja")
    expect(day(time)).toContain("10月")
    await setLocale("en")
    expect(day(time)).toBe("Saturday, October 10")
    expect(ago(time - 5 * 60_000, time)).toBe("5m ago")
  })

  test("detects the language from the environment", () => {
    expect(detect({ LANG: "pt_BR.UTF-8" })).toBe("br")
    expect(detect({ LANG: "pt_PT.UTF-8" })).toBe("br")
    expect(detect({ LC_ALL: "zh_TW.UTF-8", LANG: "en_US" })).toBe("zht")
    expect(detect({ LANG: "zh_CN.UTF-8" })).toBe("zh")
    expect(detect({ LANG: "nb_NO.UTF-8" })).toBe("no")
    expect(detect({ LANG: "C" })).toBe("en")
    expect(detect({ LANG: "fi_FI.UTF-8" })).toBe("en")
  })
})

describe("truncate", () => {
  test("measures terminal cells, not characters", () => {
    expect(truncate("日本語のテキストです", 9)).toBe("日本語の…")
    expect(Bun.stringWidth(truncate("日本語のテキストです", 9))).toBeLessThanOrEqual(9)
    expect(truncate("สวัสดีครับ", 20)).toBe("สวัสดีครับ")
    expect(truncate("hello world", 8)).toBe("hello w…")
  })
})
