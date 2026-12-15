// La base de tous les CONTRATS d'accès aux données (le motif « Repository ») : une classe
// abstraite, qu'on ne peut pas instancier directement, et une réponse claire quand une
// implémentation oublie une méthode.
export class AbstractRepository {
  constructor() {
    if (new.target === AbstractRepository || Object.getPrototypeOf(new.target) === AbstractRepository) {
      throw new TypeError(`${new.target.name} est abstraite : utilise une implémentation (ex. Json${new.target.name}).`);
    }
  }

  notImplemented(method) {
    return Promise.reject(new Error(`${this.constructor.name}.${method}() n'est pas implémentée.`));
  }
}
