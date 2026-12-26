package shop;

public final class Checkout {
    public static int total(int subtotal) {
        return subtotal + Shipping.fee(subtotal);
    }

    public static int quote(int subtotal) {
        return total(subtotal) - discount(subtotal);
    }

    public static int discount(int subtotal) {
        return subtotal * 5 / 100;
    }

    public static int points(int subtotal) {
        return subtotal / 10;
    }
}
