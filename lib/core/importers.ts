import { BankFile, bankFile, check, type Question } from "./model";

function parseDelimitedText(
  input: string,
  name: string,
  bankId: string,
  makeId: () => string,
): BankFile {
  const normalized = input.replace(/\r\n/g, "\n").trim();
  const rawBlocks = normalized.includes("§§§")
    ? normalized
        .split(/^\s*§§§\s*$/m)
        .map((b) => b.trim())
        .filter(Boolean)
    : normalized
        .split(/(?=^\s*§§(?:Q|題目)(?:\s|$))/m)
        .map((b) => b.trim())
        .filter(Boolean);

  check(rawBlocks.length > 0, "請貼上題目文字");

  const questions: Question[] = rawBlocks.map((block, index) => {
    const lines = block.split("\n");
    let content = "";
    const options: { id: string; text: string }[] = [];
    let answers: string[] = [];
    let explanation = "";
    let source = "";
    let tags: string[] = [];

    type Field =
      | { kind: "content" }
      | { kind: "option"; id: string }
      | { kind: "answers" }
      | { kind: "explanation" }
      | { kind: "source" }
      | { kind: "tags" };

    let current: Field | null = null;
    let buffer: string[] = [];

    const flush = () => {
      if (!current) return;
      const value = buffer.join("\n").trim();
      switch (current.kind) {
        case "content":
          content = value;
          break;
        case "option":
          options.push({ id: current.id, text: value });
          break;
        case "answers":
          answers = value
            .split(/[,，、\s]+/)
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean);
          break;
        case "explanation":
          explanation = value;
          break;
        case "source":
          source = value;
          break;
        case "tags":
          tags = value
            .split(/[,，、]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          break;
      }
      buffer = [];
    };

    for (const line of lines) {
      const tagMatch = line.match(
        /^\s*§§(Q|題目|ANS|答案|EXP|解析|TAG|標籤|SRC|來源|[A-Z])(?:\s+(.*)|\s*)$/,
      );
      if (tagMatch) {
        flush();
        const tag = tagMatch[1];
        const rest = tagMatch[2] ?? "";
        if (tag === "Q" || tag === "題目") current = { kind: "content" };
        else if (tag === "ANS" || tag === "答案") current = { kind: "answers" };
        else if (tag === "EXP" || tag === "解析")
          current = { kind: "explanation" };
        else if (tag === "TAG" || tag === "標籤") current = { kind: "tags" };
        else if (tag === "SRC" || tag === "來源") current = { kind: "source" };
        else current = { kind: "option", id: tag };
        if (rest) buffer.push(rest);
      } else {
        check(
          current !== null,
          `第 ${index + 1} 題格式不正確，請以「§§Q 題目內容」開頭`,
        );
        buffer.push(line);
      }
    }
    flush();

    check(content.length > 0, `第 ${index + 1} 題缺少題幹（§§Q）`);
    check(options.length >= 2, `第 ${index + 1} 題至少需要 2 個選項（§§A、§§B）`);
    check(answers.length > 0, `第 ${index + 1} 題缺少正確答案（§§ANS）`);

    return {
      id: makeId(),
      content,
      options,
      answers,
      explanation,
      source: source || "文字匯入",
      tags,
      revision: 1,
    };
  });

  return bankFile({
    format: "quizmaker-bank",
    version: 1,
    bank: { id: bankId, name, description: "文字匯入的題庫", questions },
  });
}

// Supports both the collision-free §§ delimited format and the legacy format:
// A,B 1. Content (A) text (B) text.
export function parseText(
  input: string,
  name: string,
  bankId: string,
  makeId: () => string,
): BankFile {
  if (/^\s*§§/m.test(input)) {
    return parseDelimitedText(input, name, bankId, makeId);
  }
  const blocks = input
    .split(/\r?\n/)
    .filter((line) => !/^\s*（\d+\s*,\s*\d+則/.test(line))
    .join("\n")
    .split(/(?=^[A-Z](?:,[A-Z])*\s+\d+\.)/m)
    .map((v) => v.trim())
    .filter(Boolean);
  check(blocks.length > 0, "請貼上題目文字");
  const questions = blocks.map((block, index) => {
    const match = block.match(/^([A-Z](?:,[A-Z])*)\s+\d+\.\s*([\s\S]+)$/);
    check(
      match,
      `第 ${index + 1} 段無法解析，請使用「§§Q / §§A / §§ANS」或「A 1. 題目 (A) 選項 (B) 選項」格式`,
    );
    const options = [
      ...match[2].matchAll(/\(([A-Z])\)\s*([\s\S]*?)(?=\([A-Z]\)|$)/g),
    ].map((m) => ({ id: m[1], text: m[2].trim() }));
    const start = match[2].search(/\([A-Z]\)/);
    check(start > 0, `第 ${index + 1} 題缺少題幹或選項`);
    return {
      id: makeId(),
      content: match[2].slice(0, start).trim(),
      options,
      answers: match[1].split(","),
      explanation: "",
      source: "文字匯入",
      tags: [],
      revision: 1,
    };
  });
  return bankFile({
    format: "quizmaker-bank",
    version: 1,
    bank: { id: bankId, name, description: "文字匯入的題庫", questions },
  });
}
