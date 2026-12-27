import { useState } from "react";
import { Link } from "react-router-dom";
import api, { extractErrorMessage } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { ageFromDateOfBirth, MINIMUM_AGE } from "../utils/age";
import Button from "./ui/Button";
import Input from "./ui/Input";
import LanguageToggle from "./LanguageToggle";

function Shell({ children }) {
    return (
        <div className="min-h-screen flex items-center justify-center bg-paper text-ink p-4">
            <main className="w-full max-w-sm space-y-4">
                <div className="flex justify-end"><div className="rounded-md bg-abyss px-1"><LanguageToggle /></div></div>
                {children}
            </main>
        </div>
    );
}

function PolicyLinks() {
    const { t } = useLanguage();
    return (
        <p className="text-xs text-ash">
            <Link to="/terms#data-protection-policy" className="text-teal underline">{t("age.dataPolicy")}</Link>
            {" · "}
            <Link to="/terms#age-of-consent" className="text-teal underline">{t("age.consentPolicy")}</Link>
        </p>
    );
}

// Shown after login to an account that has not yet confirmed its age. The server enforces the
// same rule, so this screen is only the way to answer it.
export default function AgeGate({ restricted = false }) {
    const { logout } = useAuth();
    const { t } = useLanguage();
    const [dob, setDob] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [blocked, setBlocked] = useState(restricted);

    if (blocked) {
        return (
            <Shell>
                <h1 className="font-display text-2xl">{t("age.blockedTitle")}</h1>
                <p className="text-sm text-ash">{t("age.blockedAccount", { age: MINIMUM_AGE })}</p>
                <Button type="button" fullWidth onClick={logout}>{t("age.signOut")}</Button>
                <PolicyLinks />
            </Shell>
        );
    }

    const submit = async (event) => {
        event.preventDefault();
        setError("");
        const age = ageFromDateOfBirth(dob);
        if (age === null) return setError(t("age.invalid"));

        setBusy(true);
        try {
            await api.post("/auth/age-verification", { date_of_birth: dob });
            // Reload so the session, sockets and data all start as a verified account.
            window.location.reload();
        } catch (requestError) {
            setBusy(false);
            if (requestError?.response?.data?.code === "AGE_RESTRICTED") setBlocked(true);
            else setError(extractErrorMessage(requestError));
        }
        return undefined;
    };

    return (
        <Shell>
            <h1 className="font-display text-2xl">{t("age.title")}</h1>
            <p className="text-sm text-ash">{t("age.intro", { age: MINIMUM_AGE })}</p>
            <form onSubmit={submit} noValidate className="space-y-4">
                <Input
                    label={t("age.dateOfBirth")}
                    type="date"
                    required
                    autoComplete="bday"
                    value={dob}
                    error={error}
                    onChange={(e) => { setDob(e.target.value); setError(""); }}
                />
                <p className="text-xs text-ash">{t("age.useAccount")}</p>
                <Button type="submit" fullWidth disabled={busy}>{busy ? t("age.checking") : t("age.confirm")}</Button>
            </form>
            <button type="button" className="text-sm underline text-ash" onClick={logout}>{t("age.signOut")}</button>
            <PolicyLinks />
        </Shell>
    );
}
