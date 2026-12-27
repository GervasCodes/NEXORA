const db = require("../../config/db");

const SELECT = `SELECT q.id, q.conversation_id, q.seller_id, q.buyer_id, q.service_id, q.message_id,
        q.title, q.details, q.price, q.delivery_days, q.status, q.booking_id, q.created_at,
        s.title AS service_title, b.status AS booking_status, b.payment_status AS booking_payment_status
    FROM custom_quotes q
    JOIN services s ON s.id = q.service_id
    LEFT JOIN bookings b ON b.id = q.booking_id`;

exports.findById = async (id) => {
    const [rows] = await db.query(`${SELECT} WHERE q.id = ?`, [id]);
    return rows[0];
};

exports.findByConversation = async (conversationId) => {
    const [rows] = await db.query(`${SELECT} WHERE q.conversation_id = ? ORDER BY q.id ASC`, [conversationId]);
    return rows;
};

exports.countPending = async (conversationId) => {
    const [rows] = await db.query(
        "SELECT COUNT(*) AS total FROM custom_quotes WHERE conversation_id = ? AND status = 'pending'",
        [conversationId]
    );
    return Number(rows[0].total);
};

exports.create = async ({ conversationId, sellerId, buyerId, serviceId, title, details, price, deliveryDays }) => {
    const [result] = await db.query(
        `INSERT INTO custom_quotes
        (conversation_id, seller_id, buyer_id, service_id, title, details, price, delivery_days)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [conversationId, sellerId, buyerId, serviceId, title, details, price, deliveryDays]
    );
    return result.insertId;
};

exports.setMessageId = async (id, messageId) => {
    await db.query("UPDATE custom_quotes SET message_id = ? WHERE id = ?", [messageId, id]);
};

// Only a pending quote can be declined or withdrawn. Returns false if someone else got there first.
exports.closePending = async (id, status) => {
    const [result] = await db.query(
        "UPDATE custom_quotes SET status = ?, responded_at = NOW() WHERE id = ? AND status = 'pending'",
        [status, id]
    );
    return result.affectedRows > 0;
};

// Turns a quote into an unpaid booking, in one transaction.
//
// previousBookingId is set when the buyer accepts again after the first unpaid booking
// expired. The conditional UPDATE makes sure two clicks can never create two bookings.
//
// The single booking_items row is what the wallet credits the seller from. Its quantity is 0
// because a quote holds no availability, so cancelling it must not give any units back.
exports.acceptWithBooking = async ({ quote, previousBookingId, bookingReference, startDate, endDate }) => {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [claim] = previousBookingId
            ? await connection.query(
                "UPDATE custom_quotes SET booking_id = NULL, responded_at = NOW() WHERE id = ? AND status = 'accepted' AND booking_id = ?",
                [quote.id, previousBookingId]
            )
            : await connection.query(
                "UPDATE custom_quotes SET status = 'accepted', responded_at = NOW() WHERE id = ? AND status = 'pending'",
                [quote.id]
            );

        if (claim.affectedRows === 0) {
            await connection.rollback();
            return null;
        }

        const [booking] = await connection.query(
            `INSERT INTO bookings
            (booking_reference, service_id, provider_id, customer_id,
             start_date, end_date, quantity, amount, status, payment_status)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'pending', 'unpaid')`,
            [bookingReference, quote.service_id, quote.seller_id, quote.buyer_id, startDate, endDate, quote.price]
        );

        await connection.query(
            `INSERT INTO booking_items (booking_id, service_date, quantity, unit_price, subtotal)
            VALUES (?, ?, 0, ?, ?)`,
            [booking.insertId, startDate, quote.price, quote.price]
        );

        await connection.query("UPDATE custom_quotes SET booking_id = ? WHERE id = ?", [booking.insertId, quote.id]);

        await connection.commit();
        return booking.insertId;

    } catch (error) {
        await connection.rollback();
        throw error;

    } finally {
        connection.release();
    }
};
