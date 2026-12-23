from tests.support import RealService, PROFILE, BASE
from sqlalchemy import text


class CartTests(RealService):
    def test_private_carts(self):
        a, _ = self.account()
        b, _ = self.account()
        cart = self.tool(a, "add_to_cart", dish_id="D0001")
        self.assertEqual(cart["total"],343)
        self.assertEqual(self.tool(b,"view_cart")["lines"],[])
        self.assertEqual(self.tool(a,"view_cart"),cart)

    def test_swap_rollback_and_stale(self):
        a, credentials = self.account()
        cart = self.tool(a,"add_to_cart",dish_id="D0001",expected_version=0)
        for dish,code in [("D0002","DIET_CONFLICT"),("D0010","ALLERGEN_CONFLICT")]:
            self.assertEqual(self.tool(a,"edit_cart",action="swap",dish_id="D0001",
                                       replacement_id=dish)["code"],code)
        self.assertEqual(self.tool(a,"edit_cart",action="remove",dish_id="D0001",
                                   expected_version=0)["code"],"STALE_CART")
        self.assertEqual(self.tool(a,"view_cart"),cart)
        with self.engine.connect() as conn:
            self.assertEqual(conn.execute(text("SELECT quantity FROM cart_lines WHERE dish_id='D0001' AND user_id=(SELECT id FROM users WHERE email=:email)"),{"email":credentials["email"]}).scalar_one(),1)
