"""A tiny shopping cart used for the H9loop CI/CD Agent practice exercises."""


class Cart:
    def __init__(self):
        # Each item is (name, unit_price, quantity)
        self.items = []

    def add(self, name, unit_price, quantity=1):
        if quantity < 1:
            raise ValueError("quantity must be at least 1")
        self.items.append((name, unit_price, quantity))

    def subtotal(self):
        """Sum of unit_price x quantity for every item."""
        return sum(price for _, price, qty in self.items)

    def total(self, discount_percent=0):
        """Subtotal after taking off a percentage discount (10 means 10%)."""
        sub = self.subtotal()
        return round(sub - discount_percent, 2)
