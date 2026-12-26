package shop;

public class NegativeTest {
    public static void main(String[] args) {
        try {
            Shipping.fee(-1);
            throw new AssertionError("Negative totals must be rejected");
        } catch (IllegalArgumentException expected) {
            System.out.println("Negative subtotal rejected");
        }
    }
}
