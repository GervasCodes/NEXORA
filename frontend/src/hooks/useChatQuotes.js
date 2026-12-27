import { useCallback, useEffect, useState } from "react";
import api from "../api/client";

// Quotes for one conversation. Every change to a quote also posts a chat message,
// so reloading when the newest message changes keeps both people up to date.
export default function useChatQuotes(conversationId, newestMessageId, enabled) {
    const [quotes, setQuotes] = useState([]);
    const [canQuote, setCanQuote] = useState(false);
    const [version, setVersion] = useState(0);

    useEffect(() => {
        setQuotes([]);
        setCanQuote(false);
    }, [conversationId]);

    useEffect(() => {
        if (!enabled) return undefined;
        let active = true;
        api.get(`/quotes/conversation/${conversationId}`)
            .then(({ data }) => {
                if (!active) return;
                setQuotes(data?.data?.quotes || []);
                setCanQuote(Boolean(data?.data?.can_quote));
            })
            .catch(() => {});
        return () => { active = false; };
    }, [conversationId, newestMessageId, enabled, version]);

    const reload = useCallback(() => setVersion((v) => v + 1), []);

    return { quotes, canQuote, reload };
}
