"use strict";

function unquote(value) {
    const trimmed = value.trim();
    if (
        (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
        return trimmed.slice(1, -1).replaceAll('\\"', '"');
    }
    return trimmed;
}

export function parsePostMarkdown(filename, rawText) {
    const dateMatch = filename.match(/^(\d{4})-(\d{2})-(\d{2})\.md$/);
    const sortKey = dateMatch ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}` : filename;
    let date = dateMatch ? `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}` : "";
    let title = filename.replace(/\.md$/i, "");
    let content = rawText.trim();

    const fmMatch = rawText.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/);
    if (fmMatch) {
        for (const line of fmMatch[1].split(/\r?\n/)) {
            const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
            if (!kv) continue;
            const key = kv[1].toLowerCase();
            const val = unquote(kv[2]);
            if (key === "title" && val) title = val;
            if (key === "date" && val) date = val;
        }
        content = (fmMatch[2] ?? "").trim();
    } else {
        const lines = content.split(/\r?\n/);
        const firstHeadingIdx = lines.findIndex((line) => line.trim() !== "");
        if (firstHeadingIdx !== -1 && /^#\s+/.test(lines[firstHeadingIdx].trim())) {
            title = lines[firstHeadingIdx].trim().slice(2).trim();
            content = lines.slice(firstHeadingIdx + 1).join("\n").trim();
        }
    }

    return { title, date, content, filename, sortKey };
}

export async function loadPosts() {
    try {
        const indexRes = await fetch("./posts/index.json");
        if (!indexRes.ok) return [];

        const files = await indexRes.json();
        if (!Array.isArray(files)) return [];

        const loaded = await Promise.all(
            files
                .filter((file) => typeof file === "string" && file.endsWith(".md"))
                .map(async (file) => {
                    const res = await fetch(`./posts/${encodeURIComponent(file)}`);
                    if (!res.ok) return null;
                    const text = await res.text();
                    return parsePostMarkdown(file, text);
                }),
        );

        return loaded
            .filter(Boolean)
            .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    } catch {
        return [];
    }
}
