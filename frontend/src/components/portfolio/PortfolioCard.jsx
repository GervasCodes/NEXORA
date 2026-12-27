import { useLanguage } from "../../context/LanguageContext";

// One piece of work: a photo, a short video, or a link to work hosted elsewhere.
export default function PortfolioCard({ item, children }) {
    const { t } = useLanguage();
    return (
        <figure className="border border-line rounded-lg overflow-hidden bg-paper flex flex-col">
            {item.media_type === "image" && (
                <a href={item.media_url} target="_blank" rel="noopener noreferrer">
                    <img src={item.media_url} alt={item.title} loading="lazy" className="w-full aspect-square object-cover" />
                </a>
            )}
            {item.media_type === "video" && (
                <video src={item.media_url} controls preload="metadata" playsInline aria-label={item.title} className="w-full aspect-square object-cover bg-black">
                    <track kind="captions" />
                </video>
            )}
            <figcaption className="p-3 flex-1 flex flex-col gap-1">
                <p className="text-sm font-medium break-words">{item.title}</p>
                {item.description && <p className="text-xs text-ash whitespace-pre-line break-words">{item.description}</p>}
                {item.link_url && (
                    <a href={item.link_url} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-xs text-teal hover:underline">
                        {t("portfolio.viewLink")}
                    </a>
                )}
                {children}
            </figcaption>
        </figure>
    );
}
