package shop;

public final class Shipping {
    public static final int FREE_FROM = 1000;

    public static int fee(int subtotal) {
        if (subtotal < 0) throw new IllegalArgumentException("Negative subtotal");
        return subtotal >= FREE_FROM ? 0 : 49;
    }
}
