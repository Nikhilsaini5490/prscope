package shop;

public class DiscountTest {
    public static void main(String[] args) {
        assert Checkout.discount(199) == 9 : "Expected 9 off 199, got " + Checkout.discount(199);
        assert Checkout.points(95) == 9;
        assert Checkout.points(100) == 10;
        System.out.println("Discount rounding and points match");
    }
}
