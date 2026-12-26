package shop;

public class InvoiceTest {
    public static void main(String[] args) {
        int limit = Shipping.FREE_FROM;
        String invoice = Receipt.invoice(limit);
        assert invoice.equals("Due: " + limit) : "Expected invoice " + limit + ", got " + invoice;
        System.out.println("Invoice matches the advertised total");
    }
}
