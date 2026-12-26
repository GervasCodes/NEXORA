// The other person in a conversation between any two of buyer, seller and delivery provider.
const PARTIES = [
    { idKey: "buyer_id", prefix: "buyer" },
    { idKey: "seller_id", prefix: "seller" },
    { idKey: "delivery_agent_id", prefix: "agent" }
];

export const otherParty = (conversation, userId) => {
    const party = PARTIES.find((p) => conversation[p.idKey] && conversation[p.idKey] !== userId);
    if (!party) return { name: "", photo: null };
    const { prefix } = party;
    return {
        name: [conversation[`${prefix}_first_name`], conversation[`${prefix}_last_name`]].filter(Boolean).join(" "),
        photo: conversation[`${prefix}_photo_url`] || null
    };
};
