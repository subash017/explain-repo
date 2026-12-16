import os


class Store:
    def __init__(self):
        self._data = {"hello": "world"}
        self.shared_url = os.environ.get("STORE_URL")

    def get(self, key):
        return self._data.get(key)
