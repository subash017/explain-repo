class Store:
    def __init__(self):
        self._data = {"hello": "world"}

    def get(self, key):
        return self._data.get(key)
