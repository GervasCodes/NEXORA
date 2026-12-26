import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { extractErrorMessage } from "../api/client";
import { useLanguage } from "../context/LanguageContext";
import Button from "./ui/Button";

// Message the other people on an order. The server checks that both sides belong to it.
export default function OrderChatButtons({ orderId, roles, className = "" }) {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");

    const open = async (role) => {
        setBusy(role);
        setError("");
        try {
            const { data } = await api.post("/chat/conversations/order", { order_id: orderId, with: role });
            navigate(`/messages/${data.data.id}`);
        } catch (requestError) {
            setError(extractErrorMessage(requestError));
            setBusy("");
        }
    };

    return (
        <div className={`flex flex-wrap items-center gap-2 ${className}`}>
            {roles.map((role) => (
                <Button key={role} type="button" variant="secondary" size="sm" disabled={busy === role} onClick={() => open(role)}>
                    {t(`chat.order.${role}`)}
                </Button>
            ))}
            {error && <p role="alert" className="text-coral text-xs w-full">{error}</p>}
        </div>
    );
}
