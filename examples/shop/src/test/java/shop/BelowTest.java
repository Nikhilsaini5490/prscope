package shop;

public class BelowTest {
    public static void main(String[] args) {
        int subtotal = Shipping.FREE_FROM - 1;
        assert Shipping.fee(subtotal) == 49 : "Shipping charge missing below the threshold";
        assert Checkout.total(subtotal) == subtotal + 49;
        System.out.println("Standard delivery below the threshold");
    }
}
