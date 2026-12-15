import functools


def logged(fn):
    @functools.wraps(fn)
    def wrapper(*args):
        return fn(*args)

    return wrapper


def retry(times):
    def decorate(fn):
        return fn

    return decorate


@logged
def load():
    return 1


@retry(times=3)
@logged
def save():
    return 2


class Service:
    @property
    def name(self):
        return "svc"

    @staticmethod
    @logged
    def build():
        return Service()
