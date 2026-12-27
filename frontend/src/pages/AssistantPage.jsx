import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import PageMeta from "../components/PageMeta";
import { useAIAssistant } from "../context/AIAssistantContext";

// The drawer renders full screen on this route; closing it leaves the page.
export default function AssistantPage() {
    const { isOpen, open, close } = useAIAssistant();
    const navigate = useNavigate();
    const opened = useRef(false);
    useEffect(() => { open(); return () => close(); }, [open, close]);
    useEffect(() => {
        if (isOpen) opened.current = true;
        else if (opened.current) navigate("/");
    }, [isOpen, navigate]);
    return <PageMeta title="Nexora Assistant" noIndexFollow />;
}
