import click


@click.command()
def hello():
    click.echo("hi")


def main():
    hello()


if __name__ == "__main__":
    main()
