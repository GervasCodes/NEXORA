import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "../../api/client";
import { useLanguage } from "../../context/LanguageContext";
import PhoneInput from "../PhoneInput";

// value: {} (use contact phone) | { paymentNumberId } | { phone } (use once)
export default function PaymentNumberPicker({ value, onChange, required = false, disabled = false }) {
    const { t } = useLanguage();
    const [numbers, setNumbers] = useState([]);
    const [save, setSave] = useState(false);
    const [pending, setPending] = useState(null);
    const [code, setCode] = useState("");
    const [error, setError] = useState("");
    const other = value.phone !== undefined;
    const [label, setLabel] = useState("");
    const [removing, setRemoving] = useState(null);

    const load = async (selectId) => {
        try {
            const { data } = await api.get("/payment-numbers");
            const list = Array.isArray(data?.data) ? data.data : [];
            setNumbers(list);
            const pick = list.find((n) => n.id === selectId) || list.find((n) => n.isDefault) || list[0];
            if (pick) onChange({ paymentNumberId: pick.id });
            else onChange(required ? { phone: "" } : {});
        } catch {
            setNumbers([]);
            if (required) onChange({ phone: "" });
        }
    };
    useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const run = async (fn) => {
        setError("");
        try { await fn(); } catch (e) { setError(extractErrorMessage(e)); }
    };
    const sendCode = () => run(async () => {
        const { data } = await api.post("/payment-numbers", { phone: value.phone, label });
        setPending(data.data.id);
    });
    const verify = () => run(async () => {
        await api.post(`/payment-numbers/${pending}/verify`, { code });
        const id = pending;
        setPending(null); setSave(false); setCode("");
        await load(id);
    });

    const makeDefault = (id) => run(async () => {
        await api.patch(`/payment-numbers/${id}/default`);
        await load(id);
    });
    const remove = (id) => run(async () => {
        await api.delete(`/payment-numbers/${id}`);
        setRemoving(null);
        await load();
    });

    return (
        <fieldset className="space-y-2" disabled={disabled}>
            <legend className="text-sm mb-1">{t("payNumber.title")}</legend>
            {numbers.map((n) => (
                <div key={n.id} className="flex flex-wrap items-center gap-x-3">
                    <label className="flex items-center gap-3 min-h-[44px]">
                        <input type="radio" name="pay-number" checked={value.paymentNumberId === n.id} onChange={() => onChange({ paymentNumberId: n.id })} />
                        <span>{n.masked}</span>
                        {n.label && <span className="text-xs">{n.label}</span>}
                        {n.isDefault && <span className="text-xs text-ash">{t("payNumber.default")}</span>}
                    </label>
                    {!n.isDefault && n.verified && <button type="button" className="underline text-xs min-h-[44px]" onClick={() => makeDefault(n.id)}>{t("payNumber.setDefault")}</button>}
                    <button type="button" className="underline text-xs min-h-[44px]" onClick={() => (removing === n.id ? remove(n.id) : setRemoving(n.id))}>
                        {removing === n.id ? t("payNumber.confirmRemove") : t("payNumber.remove")}
                    </button>
                </div>
            ))}
            <label className="flex items-center gap-3 min-h-[44px]">
                <input type="radio" name="pay-number" checked={other} onChange={() => onChange({ phone: "" })} />
                <span>{t("payNumber.other")}</span>
            </label>
            {other && (
                <div className="space-y-2">
                    <PhoneInput id="pay-number-new" aria-label={t("payNumber.other")} value={value.phone} onChange={(phone) => { setPending(null); onChange({ phone }); }} />
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
                        {t("payNumber.save")}
                    </label>
                    {save && !pending && <input className="border rounded px-3 py-2 w-full bg-paper" maxLength={40} aria-label={t("payNumber.label")} placeholder={t("payNumber.label")} value={label} onChange={(e) => setLabel(e.target.value)} />}
                    {save && !pending && <button type="button" className="underline text-sm" onClick={sendCode}>{t("payNumber.sendCode")}</button>}
                    {pending && (
                        <div className="flex gap-2">
                            <input className="border rounded px-3 py-2 w-32 bg-paper" inputMode="numeric" maxLength={6} aria-label={t("payNumber.code")} placeholder={t("payNumber.code")} value={code} onChange={(e) => setCode(e.target.value)} />
                            <button type="button" className="underline text-sm" onClick={verify}>{t("payNumber.verify")}</button>
                        </div>
                    )}
                </div>
            )}
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </fieldset>
    );
}
