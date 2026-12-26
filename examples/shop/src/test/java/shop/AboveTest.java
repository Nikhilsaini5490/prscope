package shop;

public class AboveTest {
    public static void main(String[] args) {
        int subtotal = Shipping.FREE_FROM + 1;
        assert Checkout.total(subtotal) == subtotal;
        assert Receipt.preview(subtotal).equals("Shipping: 0");
        System.out.println("No delivery charge above the threshold");
    }
}
