package shop;

public final class Receipt {
    public static String preview(int subtotal) {
        return "Shipping: " + Shipping.fee(subtotal);
    }

    public static String invoice(int subtotal) {
        return "Due: " + Checkout.total(subtotal);
    }

    public static String summary(int subtotal) {
        return "Pay " + Checkout.quote(subtotal) + " and earn " + Checkout.points(subtotal);
    }
}
