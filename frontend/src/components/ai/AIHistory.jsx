import { useState } from "react";
import api from "../../api/client";
import { useLanguage } from "../../context/LanguageContext";

export default function AIHistory({ onOpen, onNew }) {
    const { t } = useLanguage();
    const [items, setItems] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [failed, setFailed] = useState(false);
    const [edit, setEdit] = useState(null);
    const [noName, setNoName] = useState(() => {
        try { return localStorage.getItem("nexora_ai_no_name") === "1"; } catch { return false; }
    });
    const toggleName = (checked) => {
        setNoName(checked);
        try { localStorage.setItem("nexora_ai_no_name", checked ? "1" : "0"); } catch { /* storage blocked */ }
    };
    const rename = () => run(async () => {
        await api.patch(`/ai/conversations/${edit.id}`, { title: edit.title });
        setEdit(null);
        await load();
    });

    const run = async (fn) => {
        setFailed(false);
        try { await fn(); } catch { setFailed(true); }
    };
    const load = () => run(async () => setItems((await api.get("/ai/conversations")).data.data));
    const open = (id) => run(async () => {
        const { data } = await api.get(`/ai/conversations/${id}`);
        onOpen(id, data.data.messages);
        setItems(null);
    });
    const remove = (key) => {
        if (confirm !== key) return setConfirm(key);
        return run(async () => {
            await api.delete(key === "all" ? "/ai/conversations" : `/ai/conversations/${key}`);
            setConfirm(null);
            onNew();
            await load();
        });
    };
    const button = "underline text-sm min-h-[44px]";

    return (
        <div className="px-4 border-b border-line">
            <div className="flex gap-4">
                <button type="button" className={button} aria-expanded={items !== null} onClick={() => (items ? setItems(null) : load())}>{t("aiHistory.title")}</button>
                <button type="button" className={button} onClick={() => { onNew(); setItems(null); }}>{t("aiHistory.new")}</button>
            </div>
            {failed && <p role="alert" className="text-sm">{t("aiHistory.error")}</p>}
            {items && (
                <div className="max-h-52 overflow-y-auto">
                    <p className="text-xs text-ash">{t("aiHistory.notice")}</p>
                    <label className="flex items-center gap-2 text-sm min-h-[44px]">
                        <input type="checkbox" checked={noName} onChange={(e) => toggleName(e.target.checked)} />
                        {t("aiHistory.noName")}
                    </label>
                    {edit && (
                        <div className="flex gap-2">
                            <input className="border rounded px-2 py-2 flex-1 bg-paper" maxLength={80} aria-label={t("aiHistory.rename")} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
                            <button type="button" className={button} onClick={rename}>{t("aiHistory.save")}</button>
                        </div>
                    )}
                    {items.length === 0 && <p className="text-sm py-2">{t("aiHistory.empty")}</p>}
                    {items.map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-2">
                            <button type="button" className="text-sm text-left truncate min-h-[44px]" onClick={() => open(c.id)}>{c.title}</button>
                            <button type="button" className={`${button} ml-auto`} onClick={() => setEdit({ id: c.id, title: c.title })}>{t("aiHistory.rename")}</button>
                            <button type="button" className={button} onClick={() => remove(c.id)}>{t(confirm === c.id ? "aiHistory.confirm" : "aiHistory.delete")}</button>
                        </div>
                    ))}
                    {items.length > 0 && <button type="button" className={button} onClick={() => remove("all")}>{t(confirm === "all" ? "aiHistory.confirm" : "aiHistory.deleteAll")}</button>}
                </div>
            )}
        </div>
    );
}
