import unittest

from shopcart.cart import Cart


class CartTests(unittest.TestCase):
    def test_empty_cart_is_zero(self):
        self.assertEqual(Cart().subtotal(), 0)

    def test_subtotal_single_item(self):
        c = Cart()
        c.add("Pen", 10.00)
        self.assertEqual(c.subtotal(), 10.00)

    def test_subtotal_uses_quantity(self):
        c = Cart()
        c.add("Pen", 10.00, 3)
        c.add("Book", 50.00, 2)
        self.assertEqual(c.subtotal(), 130.00)

    def test_total_with_ten_percent_discount(self):
        c = Cart()
        c.add("Book", 200.00, 1)
        self.assertEqual(c.total(discount_percent=10), 180.00)

    def test_zero_quantity_is_rejected(self):
        c = Cart()
        with self.assertRaises(ValueError):
            c.add("Pen", 10.00, 0)


if __name__ == "__main__":
    unittest.main()
