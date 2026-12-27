// Renders assistant text with lists, bold and safe links. No raw HTML.
// "/group-buys" reads as "Group buys": the link still works, without the slashes.
const pageName = (path) => {
    const parts = path.split(/[?#]/)[0].split("/").filter((p) => p && p !== "new");
    const name = (parts[parts.length - 1] || "home").replace(/-/g, " ");
    return name.charAt(0).toUpperCase() + name.slice(1);
};

const inline = (line) => line.split(/(\*\*[^*]+\*\*|\s+|[()])/).map((part, i) => {
    if (!part) return null;
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const [, url, tail] = part.match(/^((?:https:\/\/|\/(?=[a-z]))\S*?)([.,!?;:]*)$/) || [];
    if (url) return <span key={i}><a className="underline break-all" href={url} rel="noopener noreferrer">{url.startsWith("/") ? pageName(url) : url}</a>{tail}</span>;
    return part;
});

export default function SafeText({ text }) {
    const blocks = [];
    String(text || "").split("\n").forEach((line) => {
        const item = line.match(/^\s*(?:•|-)\s+(.*)$/);
        const last = blocks[blocks.length - 1];
        if (!item) blocks.push({ line });
        else if (last?.items) last.items.push(item[1]);
        else blocks.push({ items: [item[1]] });
    });
    return blocks.map((b, i) => (b.items
        ? <ul key={i} className="list-disc pl-5">{b.items.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>
        : <p key={i} className="min-h-[1em]">{inline(b.line)}</p>));
}
