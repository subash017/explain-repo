from src.store import Store


def handle(request):
    """Entry point: look up a key and return it."""
    store = Store()
    value = store.get(request["key"])
    return {"value": value}


if __name__ == "__main__":
    print(handle({"key": "hello"}))
