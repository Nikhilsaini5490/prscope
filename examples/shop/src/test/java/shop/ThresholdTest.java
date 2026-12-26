package shop;

public class ThresholdTest {
    public static void main(String[] args) {
        int threshold = Shipping.FREE_FROM;
        int actual = Shipping.fee(threshold);
        assert actual == 0 : "At " + threshold + ", expected 0 shipping but got " + actual;
        System.out.println("Free shipping starts at " + threshold);
    }
}
