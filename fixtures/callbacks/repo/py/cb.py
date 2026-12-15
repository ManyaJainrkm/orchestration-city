import threading


def on_tick():
    return 1


def schedule(items):
    threading.Timer(1.0, on_tick).start()
    doubled = list(map(double, items))
    return sorted(doubled, key=weight)


def double(x):
    return x * 2


def weight(x):
    return -x
